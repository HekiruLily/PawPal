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

    @Test void batchDeadlineCancelsRunningReadsAndWorkerRecovers() throws Exception {
        FirebaseService firebase = spy(new FirebaseService(false, "demo-pawpal", "", new ObjectMapper()));
        CountDownLatch interrupted = new CountDownLatch(1);
        org.springframework.test.util.ReflectionTestUtils.setField(firebase, "readTimeoutMs", 100L);
        try {
            doAnswer(call -> {
                try { Thread.sleep(10000); }
                catch (InterruptedException e) { interrupted.countDown(); Thread.currentThread().interrupt(); throw new ApiException(503, "Interrupted"); }
                return null;
            }).when(firebase).read("slow");
            long start = System.nanoTime();
            assertEquals(503, assertThrows(ApiException.class, () -> firebase.readMany(List.of("slow"))).getStatus());
            assertTrue(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start) < 2000);
            assertTrue(interrupted.await(2, TimeUnit.SECONDS));
            doReturn(new ObjectMapper().valueToTree("ok")).when(firebase).read("ok");
            assertEquals("ok", firebase.readMany(List.of("ok")).get("ok").asText());
        } finally { firebase.close(); }
    }
    @Test void fullQueueRejectsBatchAndCancelsItsQueuedWork() throws Exception {
        FirebaseService firebase = spy(new FirebaseService(false, "demo-pawpal", "", new ObjectMapper()));
        java.util.concurrent.ThreadPoolExecutor executor = (java.util.concurrent.ThreadPoolExecutor)
                org.springframework.test.util.ReflectionTestUtils.getField(firebase, "readers");
        CountDownLatch release = new CountDownLatch(1), started = new CountDownLatch(8);
        java.util.concurrent.ExecutorService caller = java.util.concurrent.Executors.newSingleThreadExecutor();
        try {
            doAnswer(call -> { started.countDown(); release.await(); return new ObjectMapper().valueToTree("ok"); }).when(firebase).read(anyString());
            var running = caller.submit(() -> firebase.readMany(java.util.stream.IntStream.range(0,8).mapToObj(i -> "slow"+i).toList()));
            assertTrue(started.await(3, TimeUnit.SECONDS));
            for (int i=0; i<127; i++) executor.submit(() -> null);
            assertEquals(503, assertThrows(ApiException.class, () -> firebase.readMany(List.of("queued", "rejected"))).getStatus());
            assertTrue(executor.getQueue().size() <= 127);
            verify(firebase, never()).read("queued");
            release.countDown(); running.get(3, TimeUnit.SECONDS);
        } finally { release.countDown(); caller.shutdownNow(); firebase.close(); }
    }
}
