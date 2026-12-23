package com.cpt202.appointment_system.Models;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.Locale;
import java.util.Set;
import static com.cpt202.appointment_system.Common.ApiException.require;

public record ManagerCustomerForm(String name, String phoneNumber, String email, String address,
                                  boolean includesEmail, String requestId, String version) {
    private static final Set<String> CREATE = Set.of("name", "phoneNumber", "email", "address", "requestId");
    private static final Set<String> UPDATE = Set.of("name", "phoneNumber", "email", "address", "version");

    public static ManagerCustomerForm parse(JsonNode body, boolean creating) {
        require(body != null && body.isObject(), "Dữ liệu hồ sơ không hợp lệ.");
        Set<String> allowed = creating ? CREATE : UPDATE;
        body.fieldNames().forEachRemaining(field -> require(allowed.contains(field), "Hồ sơ chứa trường không được phép."));
        String name = field(body, "name");
        String phone = field(body, "phoneNumber");
        String email = field(body, "email").toLowerCase(Locale.ROOT);
        String address = field(body, "address");
        require(!name.isEmpty() && name.length() <= 60, "Họ tên từ 1 đến 60 ký tự.");
        require(phone.isEmpty() || (phone.matches("[+0-9() .-]{7,20}") && phone.matches(".*[0-9].*")),
                "Số điện thoại không hợp lệ.");
        require(email.isEmpty() || (email.length() <= 100 && email.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")),
                "Email không hợp lệ.");
        require(address.length() <= 160, "Địa chỉ tối đa 160 ký tự.");
        String requestId = field(body, "requestId");
        String version = field(body, "version");
        if (creating) {
            require(!phone.isEmpty() || !email.isEmpty(), "Nhập số điện thoại hoặc email liên hệ.");
            require(requestId.matches("[A-Za-z0-9_-]{16,36}"), "Mã yêu cầu tạo không hợp lệ.");
        } else {
            require(!version.isEmpty() && version.length() <= 256, "Cần phiên bản hồ sơ hợp lệ.");
        }
        return new ManagerCustomerForm(name, phone, email, address, body.has("email"), requestId, version);
    }

    private static String field(JsonNode body, String name) {
        JsonNode value = body.get(name);
        if (value == null || value.isNull()) return "";
        require(value.isTextual(), "Các trường hồ sơ phải là chuỗi.");
        return value.textValue().trim();
    }
}
