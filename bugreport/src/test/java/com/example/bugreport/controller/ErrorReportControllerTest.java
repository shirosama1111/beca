package com.example.bugreport.controller;

import com.example.bugreport.dto.UpdateReportRequest;
import com.example.bugreport.entity.ErrorReport;
import com.example.bugreport.security.JwtFilter.AuthPrincipal;
import com.example.bugreport.service.ErrorReportService;
import com.example.bugreport.service.NotificationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ErrorReportControllerTest {
    private ErrorReportService reports;
    private NotificationService notifications;
    private ErrorReportController controller;

    @BeforeEach
    void setUp() {
        reports = mock(ErrorReportService.class);
        notifications = mock(NotificationService.class);
        controller = new ErrorReportController(reports, notifications);
    }

    @Test
    void reporterCannotReadInternalComments() {
        ErrorReport report = ErrorReport.builder().id(10L).reporterUserId(7L).build();
        when(reports.getById(10L)).thenReturn(report);
        when(reports.getPublicComments(10L)).thenReturn(List.of());
        var user = auth("reporter", 7L, "ROLE_USER");

        var response = controller.getComments(10L, user);

        assertEquals(List.of(), response.getBody());
        verify(reports).getPublicComments(10L);
        verify(reports, never()).getComments(10L);
    }

    @Test
    void userCannotSetInternalCommentType() {
        ErrorReport report = ErrorReport.builder().id(10L).reporterUserId(7L).build();
        when(reports.getById(10L)).thenReturn(report);
        var request = new com.example.bugreport.dto.CommentRequest();
        request.setText("private note");
        request.setType("INTERNAL");

        var response = controller.addComment(10L, request, auth("reporter", 7L, "ROLE_USER"));

        assertEquals("PUBLIC", request.getType());
        verify(reports).addComment(10L, request, auth("reporter", 7L, "ROLE_USER"));
    }

    @Test
    void unassignedDeveloperCannotChangeReportStatus() {
        ErrorReport report = ErrorReport.builder().id(10L).reporterUserId(7L).status("OPEN").build();
        when(reports.getById(10L)).thenReturn(report);
        UpdateReportRequest request = new UpdateReportRequest();
        request.setStatus("IN_PROGRESS");

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> controller.update(10L, request, auth("dev", 9L, "ROLE_DEVELOPER")));

        assertEquals(HttpStatus.FORBIDDEN, error.getStatusCode());
        verify(reports, never()).update(anyLong(), any(), anyString());
    }

    @Test
    void closingReportRequiresConfirmationAndReason() {
        ErrorReport report = ErrorReport.builder().id(10L).reporterUserId(7L).status("IN_PROGRESS").assignee("dev").build();
        when(reports.getById(10L)).thenReturn(report);
        UpdateReportRequest request = new UpdateReportRequest();
        request.setStatus("CLOSED");

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> controller.update(10L, request, auth("dev", 9L, "ROLE_DEVELOPER")));

        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
        verify(reports, never()).update(anyLong(), any(), anyString());
    }

    private UsernamePasswordAuthenticationToken auth(String name, Long id, String role) {
        return new UsernamePasswordAuthenticationToken(new AuthPrincipal(name, id), null,
                List.of(new SimpleGrantedAuthority(role)));
    }
}
