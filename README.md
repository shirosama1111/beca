# Beca — Hệ thống báo cáo lỗi

Ứng dụng báo cáo và phân tích lỗi được xây dựng bằng Spring Boot, Java, HTML/CSS/JavaScript, cùng dịch vụ phân loại lỗi bằng Python ML.

## Yêu cầu

- Java 21
- Git
- Python 3.10 trở lên (nếu chạy dịch vụ ML)
- Trình duyệt web

## 1. Tải dự án

```bash
git clone https://github.com/shirosama1111/beca.git
cd beca
```

## 2. Khởi động ứng dụng Spring Boot

Dự án chính nằm trong thư mục `bugreport`. Cơ sở dữ liệu mặc định là H2 trong bộ nhớ, dữ liệu sẽ được tạo lại khi khởi động lại.

### macOS/Linux

```bash
cd bugreport
./mvnw spring-boot:run
```

### Windows

```bat
cd bugreport
mvnw.cmd spring-boot:run
```

Sau khi chạy thành công, truy cập:

- Trang chủ: http://localhost:8080
- Đăng nhập: http://localhost:8080/login.html
- H2 Console: http://localhost:8080/h2-console

Thông tin H2 trong `application.properties`:

- JDBC URL: `jdbc:h2:mem:bugreport`
- Username: `sa`
- Password: để trống

## 3. Chạy dịch vụ ML (tùy chọn)

Dịch vụ ML mặc định chạy ở cổng `8091`. Mở terminal thứ hai tại thư mục gốc của dự án.

### macOS/Linux

```bash
git fetch origin ai-beta
git show origin/ai-beta:test2/test2-dataset-evaluation-pipeline/test2/data/bug_dataset.jsonl > /tmp/bug_dataset.jsonl

cd ai-ml-service
python3 -m venv .venv
source .venv/bin/bin/activate
pip install -r requirements.txt
AI_BETA_DATASET_PATH=/tmp/bug_dataset.jsonl python app.py
```

### Windows

```bat
cd ai-ml-service
py -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
set AI_BETA_DATASET_PATH=duong-dan-den-bug_dataset.jsonl
python app.py
```

Kiểm tra dịch vụ ML:

```bash
curl http://localhost:8091/health
```

Spring Boot mặc định gọi ML service tại `http://localhost:8091/predict`.

Nếu chạy Spring Boot và ML service cùng máy, không cần cấu hình thêm `ML_MODEL_URL`. Nếu muốn thay đổi địa chỉ:

```bash
export ML_MODEL_URL=http://localhost:8091/predict
```

Trên Windows:

```bat
set ML_MODEL_URL=http://localhost:8091/predict
mvnw.cmd spring-boot:run
```

## 4. Cấu hình LLM Gemini (có free tier)

LLM dùng Google Gemini API qua endpoint tương thích OpenAI. Tạo API key trong [Google AI Studio](https://aistudio.google.com/app/apikey), sau đó đặt key vào biến môi trường `AI_API_KEY` — không commit key vào mã nguồn. Mặc định ứng dụng dùng model `gemini-3.8-flash` và endpoint bên dưới; có thể override bằng `AI_API_URL` hoặc `AI_MODEL`.

### macOS/Linux

```bash
export AI_API_KEY=your-google-ai-studio-api-key
export AI_API_URL=https://generativelanguage.googleapis.com/v1beta/openai/chat/completions
export AI_MODEL=gemini-3.8-flash
cd bugreport
./mvnw spring-boot:run
```

### Windows

```bat
set AI_API_KEY=your-google-ai-studio-api-key
set AI_API_URL=https://generativelanguage.googleapis.com/v1beta/openai/chat/completions
set AI_MODEL=gemini-3.8-flash
cd bugreport
mvnw.cmd spring-boot:run
```

Google có giới hạn sử dụng và quota miễn phí có thể thay đổi theo khu vực/chính sách. Không gửi dữ liệu nhạy cảm hoặc thông tin cá nhân không cần thiết tới provider. Nếu chưa cấu hình key, Rule-based và ML vẫn hoạt động; phần LLM trả trạng thái `NOT_CONFIGURED`.

## 5. Các trang phân tích

Sau khi đăng nhập:

- Phân tích báo cáo: http://localhost:8080/ai-analysis.html
- Người dùng thường chỉ xem báo cáo của mình.
- Developer/Admin có thể xem nhiều báo cáo hơn.
- Admin review pipeline: http://localhost:8080/admin-ai-review.html

## Build và chạy file JAR

```bash
cd bugreport
./mvnw clean package
java -jar target/bugreport-0.0.1-SNAPSHOT.jar
```

Trên Windows dùng `mvnw.cmd` thay cho `./mvnw`.

## Ghi chú

- CSDL H2 là dữ liệu tạm trong bộ nhớ; cấu hình PostgreSQL không được thiết lập mặc định.
- Dataset ML thuộc nhánh `ai-beta` và chỉ dùng các dòng có `metadata.split=train` để huấn luyện.
- Các nhãn/dataset synthetic không thay thế đánh giá của con người.
- Chạy ML và các API key chỉ trong mạng/private environment khi triển khai thực tế.

## Cấu trúc trang theo vai trò

| Vai trò | Trang | Chức năng |
|---|---|---|
| Customer (USER) | `/index.html` | Gửi báo cáo, theo dõi tiến độ, **chat với developer** |
| Developer | `/dashboard.html`, `/developer.html`, `/approvals.html`, `/ai-analysis.html` | Tổng quan, hàng đợi xử lý + chat, duyệt & chọn mức độ |
| Admin | các trang của Developer + `/admin-ai-review.html`, `/admin-rules.html`, `/admin-users.html` | Quản lý rule (chọn mức độ/nhóm lỗi/từ khóa từ danh sách), AI review, người dùng |

- Thanh điều hướng, chuông thông báo và kiểm tra quyền dùng chung ở `js/common.js`; mỗi trang tự chuyển người dùng về trang đúng vai trò.
- Thông báo được lưu DB (`user_notifications`) và đẩy realtime qua SSE (`/api/notifications/subscribe?token=...`); API: `GET /api/notifications`, `POST /api/notifications/{id}/read`, `POST /api/notifications/read-all`.
- Chat: `GET/POST /api/reports/{id}/chat` (customer chỉ chat trên báo cáo của mình).
- Gợi ý mức độ khi duyệt: `GET /api/reports/{id}/severity-suggestion` (rule + ML). Rule admin có thêm `severity`, `category`; lựa chọn lấy từ `GET /api/admin/ai/rules/options`.
