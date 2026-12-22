package com.cpt202.appointment_system.Config;

import com.zaxxer.hikari.HikariDataSource;
import java.util.Map;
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
        // Avoid a network ping on every checkout during a short burst of online requests.
        System.getProperties().putIfAbsent("com.zaxxer.hikari.aliveBypassWindowMs", "8000");
        HikariDataSource general = pool(properties, environment);
        int limit = general.getMaximumPoolSize();
        HikariDataSource writes = general;
        if (limit >= 2) {
            writes = pool(properties, environment);
            int reserved = Math.min(2, limit - 1);
            general.setMaximumPoolSize(limit - reserved);
            writes.setMaximumPoolSize(reserved);
            writes.setTransactionIsolation("TRANSACTION_READ_COMMITTED");
            writes.setAutoCommit(false);
            writes.setMinimumIdle(1);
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

        BookingPools(HikariDataSource general, HikariDataSource writes) {
            this.general = general;
            this.writes = writes;
            setTargetDataSources(Map.of(true, writes, false, general));
            setDefaultTargetDataSource(general);
        }

        @Override protected Object determineCurrentLookupKey() {
            return Boolean.TRUE.equals(startingWrite.get());
        }

        @Override public void close() {
            if (writes != general) writes.close();
            general.close();
        }
    }
}
