package com.example.bugreport.config;

import com.example.bugreport.entity.AnalysisRule;
import com.example.bugreport.repository.AnalysisRuleRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import java.util.List;

/** Tạo sẵn các rule phân tích mặc định khi bảng còn trống (H2 in-memory bị xóa mỗi lần khởi động lại). */
@Component
@RequiredArgsConstructor
public class DefaultRulesSeeder implements ApplicationRunner {
    private final AnalysisRuleRepository rules;

    private static AnalysisRule rule(String name, String severity, String category, String keywords, String finding) {
        return AnalysisRule.builder().name(name).severity(severity).category(category).keywords(keywords).finding(finding).enabled(true).build();
    }

    @Override
    public void run(ApplicationArguments args) {
        if (rules.count() > 0) return;
        rules.saveAll(List.of(
                rule("Giao diện không hiển thị", "MEDIUM", "UI", "không hiện, ko hiện, không hiển thị, ko hiển thị, không load, trắng trang, white screen, render",
                        "Có dấu hiệu nội dung không hiển thị; kiểm tra dữ liệu API trả về, lỗi console khi render và điều kiện ẩn/hiện của thành phần."),
                rule("Vỡ bố cục giao diện", "LOW", "UI", "layout, css, overflow, responsive, lệch, tràn",
                        "Có dấu hiệu lỗi bố cục; kiểm tra CSS, kích thước màn hình và các phần tử bị tràn."),
                rule("Lỗi kết nối API / mạng", "HIGH", "API", "failed to fetch, timeout, connection refused, cors, bad gateway, network error",
                        "Có dấu hiệu lỗi gọi API; kiểm tra endpoint, CORS, timeout và trạng thái server."),
                rule("Server trả lỗi 5xx", "HIGH", "API", "internal server error, http 500, status 500, 502, 503, 504",
                        "Server trả lỗi nội bộ; xem log phía backend tại thời điểm lỗi và kiểm tra dữ liệu gửi lên."),
                rule("Chậm / giật lag", "MEDIUM", "PERFORMANCE", "slow, latency, lag, chậm, đơ, treo",
                        "Có dấu hiệu chậm; xem metrics CPU/RAM, truy vấn nặng và số lượng request tại thời điểm lỗi."),
                rule("Tràn bộ nhớ / CPU cao", "HIGH", "PERFORMANCE", "outofmemory, memory leak, high cpu, heap space",
                        "Nghi ngờ rò rỉ bộ nhớ hoặc tốn CPU; kiểm tra vòng lặp, listener và cache không được giải phóng."),
                rule("Lỗi xác thực / phân quyền", "HIGH", "SECURITY", "unauthorized, forbidden, token expired, permission denied, 401, 403, hết phiên",
                        "Có dấu hiệu lỗi xác thực/phân quyền; kiểm tra token, vai trò và thời hạn phiên."),
                rule("Rủi ro bảo mật", "CRITICAL", "SECURITY", "xss, csrf, sql injection, lộ dữ liệu, rò rỉ dữ liệu, data leak",
                        "Có thể có rủi ro bảo mật nghiêm trọng; cần xem xét ngay và hạn chế quyền truy cập liên quan."),
                rule("Lỗi cơ sở dữ liệu", "HIGH", "DATABASE", "sql, deadlock, constraint violation, duplicate key, lock wait, database",
                        "Có dấu hiệu lỗi cơ sở dữ liệu; kiểm tra truy vấn, constraint và transaction."),
                rule("Null / undefined", "MEDIUM", "LOGIC", "nullpointerexception, null pointer, undefined is not, cannot read properties, typeerror",
                        "Có dấu hiệu null/undefined; kiểm tra dữ liệu đầu vào và vị trí stack trace."),
                rule("Ứng dụng crash / treo", "CRITICAL", "OTHER", "crash, freeze, not responding, không truy cập được, sập",
                        "Ứng dụng có dấu hiệu ngừng hoạt động; cần thêm log, thời điểm xảy ra và các bước tái hiện.")));
    }
}
