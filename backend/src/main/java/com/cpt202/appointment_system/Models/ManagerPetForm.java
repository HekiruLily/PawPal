package com.cpt202.appointment_system.Models;

import java.util.Set;
import com.fasterxml.jackson.databind.JsonNode;
import static com.cpt202.appointment_system.Common.ApiException.require;

public record ManagerPetForm(String version, String name, String species, String breed, int age,
                             String size, String gender, String notes, String imageURL) {
    private static final Set<String> FIELDS = Set.of("version", "name", "species", "breed", "age",
            "size", "gender", "notes", "imageURL");

    public static ManagerPetForm fromJson(JsonNode body) {
        require(body != null && body.isObject(), "Thông tin hồ sơ không hợp lệ.");
        body.fieldNames().forEachRemaining(field ->
                require(FIELDS.contains(field), "Hồ sơ có trường không được phép cập nhật."));
        String version = text(body, "version");
        require(!version.isBlank() && version.length() <= 512, "Phiên bản hồ sơ không hợp lệ.");
        JsonNode age = body.path("age");
        require(age.isIntegralNumber() && age.canConvertToInt(), "Nhập số tuổi nguyên từ 0 đến 30.");
        String image = body.has("imageURL") ? text(body, "imageURL") : null;
        require(image == null || image.isEmpty() || (image.length() <= 2048
                && image.startsWith("https://res.cloudinary.com/")), "Ảnh cần được tải lên Cloudinary trước khi lưu.");
        return new ManagerPetForm(version, text(body, "name").trim(), text(body, "species"),
                text(body, "breed").trim(), age.intValue(), text(body, "size"), text(body, "gender"),
                text(body, "notes").trim(), image);
    }

    private static String text(JsonNode body, String field) {
        JsonNode value = body.path(field);
        require(value.isTextual(), "Giá trị không hợp lệ cho trường " + field + ".");
        return value.textValue();
    }
}
