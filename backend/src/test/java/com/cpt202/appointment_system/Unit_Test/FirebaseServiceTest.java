package com.cpt202.appointment_system.Unit_Test;

import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.cpt202.appointment_system.Services.FirebaseService;
import com.cpt202.appointment_system.Common.ApiException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class FirebaseServiceTest {
    @Test void independentReadsRunTogetherAndDuplicatePathsAreReadOnce() {
        FirebaseService firebase = spy(new FirebaseService(false, "demo-pawpal", "", new ObjectMapper()));
        CountDownLatch started = new CountDownLatch(3);
        try {
            doAnswer(call -> {
                started.countDown();
                assertTrue(started.await(3, TimeUnit.SECONDS));
                return new ObjectMapper().valueToTree(call.getArgument(0).toString());
            }).when(firebase).read(anyString());
            var values = firebase.readMany(List.of("a", "b", "c", "a"));
            assertEquals(3, values.size());
            assertEquals("b", values.get("b").asText());
            verify(firebase, times(1)).read("a");
        } finally { firebase.close(); }
    }
    @Test void failedReadDoesNotReturnPartialTrustedData() {
        FirebaseService firebase = spy(new FirebaseService(false, "demo-pawpal", "", new ObjectMapper()));
        try {
            doThrow(new ApiException(503, "Unavailable")).when(firebase).read("roles/alice");
            assertThrows(ApiException.class, () -> firebase.readMany(List.of("roles/alice")));
        } finally { firebase.close(); }
    }
}
