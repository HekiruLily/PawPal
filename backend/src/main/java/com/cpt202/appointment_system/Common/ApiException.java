package com.cpt202.appointment_system.Common;

public class ApiException extends RuntimeException {
    private final int status;
    private final String code;
    private final Object data;

    public ApiException(int status, String message) {
        this(status, String.valueOf(status), message, null);
    }

    public ApiException(int status, String code, String message) {
        this(status, code, message, null);
    }

    public ApiException(int status, String code, String message, Object data) {
        super(message);
        this.status = status;
        this.code = code;
        this.data = data;
    }

    public int getStatus() { return status; }
    public String getCode() { return code; }
    public Object getData() { return data; }
    public static void require(boolean condition, String message) {
        if (!condition) throw new ApiException(400, message);
    }
}
