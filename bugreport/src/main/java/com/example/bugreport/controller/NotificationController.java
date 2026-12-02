package com.example.bugreport.controller;

import com.example.bugreport.security.JwtUtil;
import com.example.bugreport.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
@CrossOrigin("*")
public class NotificationController {
    private final NotificationService notificationService;
    private final JwtUtil jwtUtil;

    // EventSource cannot set Authorization headers; validate its short-lived JWT query parameter.
    @GetMapping("/subscribe")
    public SseEmitter subscribe(@RequestParam String token) {
        if (!jwtUtil.validateToken(token)) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return notificationService.subscribe(jwtUtil.extractUserId(token), jwtUtil.extractRole(token));
    }
}
