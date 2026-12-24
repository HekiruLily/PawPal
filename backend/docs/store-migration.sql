-- Proposed one-time migration. Review before running. Do not run on application startup.
CREATE TABLE stores (
 id INT PRIMARY KEY, version BIGINT NOT NULL, name VARCHAR(255) NOT NULL,
 address VARCHAR(255), phone VARCHAR(255), email VARCHAR(255), description VARCHAR(1000),
 image_url VARCHAR(1024), active BIT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE store_working_hours (
 store_id INT NOT NULL, weekday_no INT NOT NULL, time_range VARCHAR(11) NOT NULL,
 PRIMARY KEY(store_id,weekday_no), FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE store_closures (
 store_id INT NOT NULL, closed_on DATE NOT NULL, reason VARCHAR(255) NOT NULL,
 PRIMARY KEY(store_id,closed_on), FOREIGN KEY(store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE invoices (
 aid INT PRIMARY KEY, amount BIGINT NOT NULL, discount BIGINT NOT NULL, method VARCHAR(255) NOT NULL,
 paid_at DATETIME(6) NOT NULL, collected_by INT NOT NULL, store_name VARCHAR(255), address VARCHAR(255),
 pet_name VARCHAR(255), groomer_name VARCHAR(255), line_items LONGTEXT NOT NULL,
 FOREIGN KEY(aid) REFERENCES appointment(aid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE service_reviews (
 id INT PRIMARY KEY, username VARCHAR(255), service_names VARCHAR(1000), stars INT NOT NULL,
 content VARCHAR(500), image_url VARCHAR(1024), created_at DATETIME(6) NOT NULL, reply VARCHAR(500),
 replied_by INT, replied_at DATETIME(6), version BIGINT NOT NULL,
 FOREIGN KEY(id) REFERENCES appointment(aid), INDEX idx_review_date(created_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO stores(id,version,name,address,phone,email,description,image_url,active) VALUES (1,0,'PawPal','','','','','',true);
INSERT INTO store_working_hours(store_id,weekday_no,time_range) VALUES (1,1,'08:00-18:00'),(1,2,'08:00-18:00'),(1,3,'08:00-18:00'),(1,4,'08:00-18:00'),(1,5,'08:00-18:00'),(1,6,'08:00-18:00'),(1,7,'08:00-18:00');
