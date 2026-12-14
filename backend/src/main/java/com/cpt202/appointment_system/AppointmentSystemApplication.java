package com.cpt202.appointment_system;

import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class AppointmentSystemApplication {

    // Enforce the same online safeguards for IDE and jar launches before opening the pool.
    @Bean
    @Profile("online")
    public static BeanFactoryPostProcessor onlineDatabaseCheck(Environment env) {
        return factory -> {
            String url = env.getRequiredProperty("spring.datasource.url");
            String scope = env.getRequiredProperty("pawpal.firebase.booking-scope");
            if (!url.startsWith("jdbc:mysql://") || !url.matches("(?i).*[?&]sslMode=VERIFY_IDENTITY(&.*)?")
                    || !url.matches("(?i).*[?&]forceConnectionTimeZoneToSession=true(&.*)?")
                    || !scope.matches("[A-Za-z0-9-]{1,64}") || "legacy".equals(scope)
                    || !"validate".equals(env.getProperty("spring.jpa.hibernate.ddl-auto")))
                throw new IllegalStateException("Online MySQL requires verified TLS, session time zone, validate and a dedicated booking scope.");
        };
    }

	public static void main(String[] args) {
		SpringApplication.run(AppointmentSystemApplication.class, args);
		
	}

}
