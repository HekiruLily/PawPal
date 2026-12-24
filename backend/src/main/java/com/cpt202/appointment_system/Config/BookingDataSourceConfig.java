package com.cpt202.appointment_system.Config;

import com.zaxxer.hikari.HikariDataSource;
import java.util.Map;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.function.Supplier;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import javax.persistence.EntityManagerFactory;
import org.springframework.boot.autoconfigure.jdbc.DataSourceProperties;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.datasource.lookup.AbstractRoutingDataSource;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.transaction.TransactionDefinition;

/** Reuse READ_COMMITTED connections without changing MySQL defaults on unrelated requests. */
@Configuration
@Profile("online")
public class BookingDataSourceConfig {
    private final ThreadLocal<Boolean> startingWrite = new ThreadLocal<>();

    @Bean(destroyMethod = "close")
    public BookingPools dataSource(DataSourceProperties properties, Environment environment) {
        // Validate idle connections in the background instead of serial pings on each burst.
        System.getProperties().putIfAbsent("com.zaxxer.hikari.aliveBypassWindowMs", "30000");
        HikariDataSource general = pool(properties, environment);
        int limit = general.getMaximumPoolSize();
        HikariDataSource writes = general;
        if (limit >= 2) {
            writes = pool(properties, environment);
            // Keep two general connections available for concurrent home reads at the default limit.
            int reserved = Math.min(3, Math.max(1, limit - 2));
            general.setMaximumPoolSize(limit - reserved);
            general.setMinimumIdle(Math.min(3, limit - reserved));
            writes.setMaximumPoolSize(reserved);
            writes.setTransactionIsolation("TRANSACTION_READ_COMMITTED");
            writes.setAutoCommit(false);
            writes.setMinimumIdle(reserved);
            writes.addDataSourceProperty("useLocalTransactionState", "true");
            // Start the lazy pool before accepting traffic, not inside the first reservation.
            try (var connection = writes.getConnection()) {
                if (connection.getAutoCommit() || connection.getTransactionIsolation() != java.sql.Connection.TRANSACTION_READ_COMMITTED)
                    throw new IllegalStateException("Unexpected booking connection settings");
            } catch (java.sql.SQLException | RuntimeException e) {
                writes.close();
                general.close();
                throw new IllegalStateException("Cannot initialize booking pool", e);
            }
        }
        return new BookingPools(general, writes);
    }

    private HikariDataSource pool(DataSourceProperties properties, Environment env) {
        HikariDataSource pool = properties.initializeDataSourceBuilder().type(HikariDataSource.class).build();
        pool.setKeepaliveTime(30000);
        Binder.get(env).bind("spring.datasource.hikari", Bindable.ofInstance(pool));
        return pool;
    }

    @Bean
    public JpaTransactionManager transactionManager(EntityManagerFactory factory) {
        return new JpaTransactionManager(factory) {
            @Override protected void doBegin(Object transaction, TransactionDefinition definition) {
                // Hibernate acquires the connection before Spring publishes transaction metadata.
                boolean write = !definition.isReadOnly() &&
                        definition.getIsolationLevel() == TransactionDefinition.ISOLATION_READ_COMMITTED;
                if (write) startingWrite.set(true);
                try { super.doBegin(transaction, definition); }
                finally { startingWrite.remove(); }
            }
        };
    }

    public final class BookingPools extends AbstractRoutingDataSource implements AutoCloseable {
        private final HikariDataSource general, writes;
        private final ThreadLocal<SingleConnectionDataSource> slotSession = new ThreadLocal<>();

        // MySQL named locks belong to a physical session, not the transaction. Keep the
        // connection checked out until Spring has committed or rolled back, then release.
        public <T> T withSlotSession(Supplier<T> work) {
            if (slotSession.get() != null) throw new IllegalStateException("Nested booking session");
            Connection connection;
            try {
                connection = writes.getConnection();
            } catch (SQLException e) {
                throw new com.cpt202.appointment_system.Common.ApiException(503, "Không lấy được kết nối đặt lịch.");
            }
            try {
                slotSession.set(new SingleConnectionDataSource(connection, true));
                return work.get();
            } finally {
                slotSession.remove();
                try (var statement = connection.createStatement()) {
                    statement.execute("select release_all_locks()");
                } catch (SQLException e) {
                    // Never lend a connection with unverified lock state to the next request.
                    writes.evictConnection(connection);
                    org.slf4j.LoggerFactory.getLogger(BookingPools.class).warn("Discarded booking session after lock cleanup failure", e);
                } finally {
                    org.springframework.jdbc.support.JdbcUtils.closeConnection(connection);
                }
            }
        }

        @Override protected javax.sql.DataSource determineTargetDataSource() {
            var session = slotSession.get();
            return session == null ? super.determineTargetDataSource() : session;
        }

        BookingPools(HikariDataSource general, HikariDataSource writes) {
            this.general = general;
            this.writes = writes;
            setTargetDataSources(Map.of(true, writes, false, general));
            setDefaultTargetDataSource(general);
        }

        @Override protected Object determineCurrentLookupKey() {
            if (!Boolean.TRUE.equals(startingWrite.get()) || writes == general) return false;
            // Spring also applies READ_COMMITTED on general connections. Borrow only when
            // a spare is available so ordinary reads still have a connection.
            var shared = general.getHikariPoolMXBean();
            return writes.getHikariPoolMXBean().getIdleConnections() > 0
                    || shared == null || shared.getIdleConnections() < 2;
        }

        @Override public void close() {
            if (writes != general) writes.close();
            general.close();
        }
    }
}
