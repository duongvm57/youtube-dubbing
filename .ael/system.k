import ael
import ael.impl
import ael.ref

# Nguồn sự thật cho mọi khẳng định bên dưới: docs/plan.md (các mục "Kiến trúc", "Mô hình dữ liệu",
# "Truy cập server", "API server v1", "Đường phát audio"). Thêm impl.Bind khi code và test xuất hiện.

# ---------------------------------------------------------------- ý định

ael.Constraint("content_script_cannot_reach_server") {
    category = "platform"
    title = "Content script không gọi được server"
    statement = "Chrome chặn fetch từ content script tới loopback và mạng riêng, và request được phép vẫn mang Origin của trang YouTube."
    description = "Khi người dùng đã cấp quyền Local Network Access, request vẫn mang Origin của trang, nên luật Origin của server trả 403 không có header CORS."
    scope = [ref.component("content_script"), ref.component("main_world")]
}

ael.Invariant("origin_gate_on_every_request") {
    category = "security"
    title = "Luật Origin trên mọi request"
    statement = "Request mang Origin khác chrome-extension:// nhận 403 không có header CORS ở mọi endpoint, kể cả health và preflight."
    description = "Request không có Origin qua được bước này. Server không ghim extension id vì bản unpacked đổi id theo đường dẫn cài."
    scope = [ref.component("server"), ref.interface("server_api_v1")]
}

ael.Invariant("stale_epoch_clips_dropped") {
    category = "consistency"
    title = "Clip mang epoch cũ bị bỏ"
    statement = "Content script bỏ mọi clip mang epoch cũ hơn epoch hiện tại của PlaybackState và không bao giờ phát clip đó."
    description = "Tua, đổi video và đổi cài đặt đều tăng epoch. Việc server huỷ job cũ chỉ để tiết kiệm CPU, không thuộc bảo đảm này. Chưa có test; PR scheduler lồng tiếng bind test."
    scope = [ref.component("content_script")]
}

# ---------------------------------------------------------------- interface

ael.Interface("server_api_v1") {
    mechanism = "api"
    compatibility = "Chỉ thêm trong v1: đăng nhập tài khoản thêm một loại credential và có thể thêm endpoint; endpoint cũ giữ nguyên shape."
    title = "API server v1"
    statement = "API HTTP dưới /v1 cung cấp health, giọng, hàng đợi TTS, clip, phụ đề, nhạc nền và cache cho extension."
    description = "Mọi response cho Origin chrome-extension://, kể cả lỗi, mang Access-Control-Allow-Origin và expose X-Duration-S, Retry-After. Mọi endpoint đòi Bearer, trừ GET /v1/health và preflight OPTIONS. Nếu spike gọi server chọn đường phát C thì URL ký của clip và đoạn nền là ngoại lệ thứ ba."
}

ael.Interface("runtime_messaging") {
    mechanism = "wire"
    title = "Messaging trong extension"
    statement = "Message chrome.runtime giữa content script và service worker chỉ mang lệnh điều khiển và clip nhỏ."
}

ael.Interface("caption_fixture_contract") {
    mechanism = "format"
    compatibility = "Đổi quy tắc chuyển json3 sang Cue thì đổi fixture và kết quả mong đợi trong cùng một PR, cho cả hai runtime."
    title = "Bộ fixture phụ đề chung"
    statement = "Một bộ fixture json3 kèm danh sách Cue mong đợi mà test của extension và test của server cùng đọc."
    description = "Repo đang public nên fixture là json3 tổng hợp, có cue chồng nhau, event chỉ có xuống dòng và track rỗng 0 byte."
}

# ---------------------------------------------------------------- component

ael.Component("extension") {
    runtime = "chrome_mv3_extension"
    title = "Extension trình duyệt"
    statement = "Extension MV3 cho Chrome và Edge đọc phụ đề YouTube, dịch và phát lồng tiếng Việt đè lên video."
}

ael.Component("caption_model") {
    runtime = "pure_typescript_module"
    title = "Mô hình phụ đề dùng chung"
    statement = "Module thuần khai báo CaptionTrack, Cue, Segment, Translation, Clip và hàm duy nhất chuyển json3 sang Cue cho cả hai nguồn."
    description = "Khung chỉ khai báo chữ ký. Vị trí mã nguồn không buộc server phụ thuộc runtime của extension."
    consumes = [ref.interface("caption_fixture_contract")]
    forbids = [
        ael.Forbid(ref.component("server")) { reason = "Module dữ liệu thuần, test bằng fixture, không làm I/O." }
    ]
}

ael.Component("main_world") {
    parent = ref.component("extension")
    runtime = "content_script_main_world"
    title = "Script MAIN world"
    statement = "Chạy trong MAIN world của trang YouTube để đọc player response và chặn response timedtext của player."
    forbids = [
        ael.Forbid(ref.component("server")) { per = [ref.constraint("content_script_cannot_reach_server"), ref.decision("service_worker_is_server_gateway")] }
    ]
}

ael.Component("content_script") {
    parent = ref.component("extension")
    runtime = "content_script_isolated_world"
    title = "Content script"
    statement = "Giữ nút player, overlay phụ đề và scheduler phát, và là nơi duy nhất quyết định phát, pause và đổi tốc độ."
    uses = [
        ael.Use(ref.component("service_worker")) { via = [ref.interface("runtime_messaging")], purpose = "Xin bản dịch, cập nhật hàng đợi TTS và clip; không tự gọi server." }
        ael.Use(ref.component("caption_model")) { purpose = "Chuyển json3 đã chặn thành danh sách Cue và segment." }
    ]
    forbids = [
        ael.Forbid(ref.component("server")) { per = [ref.constraint("content_script_cannot_reach_server"), ref.decision("service_worker_is_server_gateway")] }
    ]
    preserves = [ref.invariant("stale_epoch_clips_dropped")]
}

ael.Component("service_worker") {
    parent = ref.component("extension")
    runtime = "mv3_service_worker"
    title = "Service worker"
    statement = "Gọi server tại ServerEndpoint.url, gọi provider dịch, cache bản dịch trong IndexedDB và giữ settings."
    description = "Worker có thể bị dừng sau 30 s rảnh. Server không giữ trạng thái gắn với kết nối, nên gửi lại hàng đợi TTS đã khai báo là đủ để khôi phục."
    implements = [ref.interface("runtime_messaging")]
    consumes = [ref.interface("server_api_v1")]
    uses = [
        ael.Use(ref.component("server")) { via = [ref.interface("server_api_v1")], purpose = "Gọi server thay cho các script chạy trong tab YouTube." }
        ael.Use(ref.component("caption_model")) { purpose = "Dùng chung type của mô hình dữ liệu." }
    ]
}

ael.Component("extension_ui") {
    parent = ref.component("extension")
    runtime = "extension_pages"
    title = "Popup và trang cài đặt"
    statement = "Popup và trang cài đặt chọn chế độ, giọng, provider, kiểu phụ đề, URL server và token, và hiện tình trạng server."
    consumes = [ref.interface("server_api_v1")]
    uses = [
        ael.Use(ref.component("service_worker")) { purpose = "Popup dùng lại hàm fetchServerHealth, không khởi động service worker trong trang." }
        ael.Use(ref.component("server")) { via = [ref.interface("server_api_v1")], purpose = "Kiểm health và ghép cặp từ trang mang Origin của extension, được CORS của server cho phép." }
    ]
}

ael.Component("server") {
    runtime = "python_fastapi_service"
    title = "Server lồng tiếng"
    statement = "Service FastAPI xác thực request, chạy TTS, lấy audio nguồn và phụ đề dự phòng, tách nhạc nền và quản lý cache."
    description = "Một bản build chạy local, trong mạng riêng hoặc sau reverse proxy TLS. Giữa các chế độ chỉ danh sách Host khác nhau, và danh sách đọc từ cấu hình, không có nhánh code riêng cho từng chế độ."
    implements = [ref.interface("server_api_v1")]
    preserves = [ref.invariant("origin_gate_on_every_request")]
    uses = [ael.Use(ref.component("caption_model")) {
        purpose = "Dùng chung phép chuyển json3 với nguồn trong trang; endpoint trả Cue[] chứ không trả json3 thô."
        parts = [ref.component("caption_model").operation("json3_to_cues")]
    }]
    consumes = [ref.interface("caption_fixture_contract")]
    forbids = [
        ael.Forbid(ref.component("extension")) { reason = "Server là service Python độc lập, không phụ thuộc code của extension." }
    ]
}

ael.Component("repo_guards") {
    runtime = "python_cli_scripts"
    title = "Script gác repo"
    statement = "Script pre-commit chặn mã kế hoạch trong tài liệu và chặn token, IP thật, tên tailnet lọt vào repo public."
}

impl.Bind(ref.component("repo_guards")) {
    owns = [impl.glob("scripts/check_*.py")]
}

ael.Component("verify") {
    title = "Kiểm tra trên Chromium"
    statement = "Playwright nạp extension unpacked, kiểm tra popup và player trên fixture tổng hợp, rồi giữ lại bằng chứng."
    forbids = [
        ael.Forbid(ref.component("extension")) { reason = "Kiểm tra bản build qua trình duyệt, không import code nội bộ." }
        ael.Forbid(ref.component("server")) { reason = "Kiểm tra server qua HTTP như extension thật." }
    ]
}

impl.Bind(ref.component("verify")) {
    owns = [impl.glob(".agents/skills/verify/**")]
    code = [impl.file("scripts/verify"), impl.symbol("runVerification")]
}

# ---------------------------------------------------------------- state và operation

ael.State(ref.component("content_script"), "playback_state") {
    form = "model"
    persistence = "memory"
    access = "owner_only"
    concurrency = "single_owner"
    title = "Trạng thái phát"
    statement = "PlaybackState giữ mode, epoch, pausedBy, userRate và appliedRate, và quyết định clip nào được phát."
    description = "Chỉ pausedBy=waitingForDub được tự chạy lại. appliedRate ghi tốc độ extension tự đặt, thay cho marker +0.001 của bản mẫu."
    preserves = [ref.invariant("stale_epoch_clips_dropped")]
}

ael.Operation(ref.component("caption_model"), "json3_to_cues") {
    title = "Chuyển json3 thành Cue"
    statement = "Chuyển payload phụ đề json3 của YouTube thành danh sách Cue theo thứ tự, với thời điểm kết thúc không chồng nhau."
    effects = ael.EffectSpec { forbids = ["io", "blocking"] }
    post = [
        "Event chỉ chứa xuống dòng bị bỏ.",
        "startS = tStartMs / 1000.",
        "endS = min(tStartMs + dDurationMs, tStartMs của cue có chữ kế tiếp) / 1000.",
    ]
}

ael.Operation(ref.component("server"), "captions_to_cues") {
    title = "Chuyển phụ đề yt-dlp thành Cue"
    statement = "Server trả Cue[] từ phụ đề yt-dlp, dùng hàm chung cho json3 và đọc riêng định dạng vtt."
    calls = [ref.component("caption_model").operation("json3_to_cues")]
}

# ---------------------------------------------------------------- decision

ael.Decision("single_json3_converter") {
    title = "Một hàm chuyển json3 duy nhất"
    statement = "Nguồn trong trang và nguồn dự phòng trên server dùng chung một hàm json3ToCues và một bộ fixture."
    rationale = "Cue ASR cuộn và chồng nhau, nên quy tắc cắt endS phải giống nhau trên mọi đường, nếu không một đường sẽ hiện hai câu cùng lúc."
    description = "PR phụ đề qua server chọn cách chạy hàm thuần trên server, không sao chép thuật toán sang Python."
    rejected_alternatives = {
        converter_per_runtime = "Hai bản cài đặt có thể lệch nhau ngoài các ca đã có trong fixture."
        use_d_duration_directly = "Dùng thẳng dDurationMs làm các cue ASR liên tiếp chồng nhau, nên hai câu cùng hiện."
        server_returns_raw_json3 = "Bảng API ghi GET /v1/captions trả Cue[], và server còn phải chuyển cả vtt, nên phép chuyển phía server không bỏ được."
    }
    governs = [
        ref.component("caption_model"),
        ref.component("caption_model").operation("json3_to_cues"),
        ref.component("server").operation("captions_to_cues"),
        ref.interface("caption_fixture_contract"),
    ]
}

ael.Decision("no_server_host_permission") {
    title = "Không host permission cho server"
    statement = "Manifest của extension không khai báo host permission nào cho server; CORS của server cho Origin chrome-extension:// làm request đi được."
    rationale = "Không có host permission thì server không thêm cảnh báo quyền lúc cài, và đổi URL server không hiện hộp thoại xin quyền."
    rejected_alternatives = {
        static_host_permissions = "Người dùng chọn URL server lúc chạy, nên pattern tĩnh phải là mọi URL và sinh cảnh báo lúc cài."
        optional_host_permissions_on_save = "Chỉ là phương án dự phòng nếu spike gọi server đo thấy preflight làm chậm rõ rệt khi server ở xa."
    }
    governs = [ref.component("extension"), ref.interface("server_api_v1")]
    motivated_by = [ref.invariant("origin_gate_on_every_request")]
}

ael.Decision("service_worker_is_server_gateway") {
    title = "Service worker là cổng gọi server"
    statement = "Content script và script MAIN world không bao giờ gọi server; service worker gọi thay cho chúng."
    rationale = "Chrome chặn fetch từ ngữ cảnh tab tới loopback và mạng riêng, và Origin của trang trượt luật Origin của server."
    description = "Quyết định này không cấm iframe trang extension. Plan để spike gọi server chọn đường phát A, B hoặc C; nếu chọn B hoặc C thì thêm một component iframe được phép gọi server."
    rejected_alternatives = {
        content_script_fetch = "Bị Local Network Access chặn, và khi được phép thì request mang Origin YouTube và nhận 403."
    }
    governs = [ref.component("content_script"), ref.component("main_world"), ref.component("service_worker")]
    motivated_by = [ref.constraint("content_script_cannot_reach_server")]
}

ael.Decision("epoch_gates_playback_client_side") {
    title = "Epoch chặn clip cũ ở client"
    statement = "Câu cũ bị chặn bằng cách so epoch trong content script; việc huỷ ở server chỉ để tiết kiệm CPU."
    rationale = "Client biết ngay khi người dùng tua, còn lệnh huỷ ở server có thể đến sau một clip đang trên đường về."
    rejected_alternatives = {
        server_side_cancel_only = "Clip đã sinh xong hoặc đang truyền lúc người dùng tua vẫn sẽ được phát."
    }
    governs = [ref.component("content_script").state("playback_state")]
    motivated_by = [ref.invariant("stale_epoch_clips_dropped")]
}

impl.Bind(ref.component("extension")) {
    owns = [impl.glob("extension/**")]
}
impl.Bind(ref.component("caption_model")) {
    owns = [impl.glob("extension/src/captions/**")]
}
impl.Bind(ref.component("caption_model").operation("json3_to_cues")) {
    code = [impl.symbol("json3ToCues", "extension/src/captions/json3.ts")]
}
impl.Bind(ref.component("content_script")) {
    owns = [impl.glob("extension/src/content/**")]
    code = [impl.symbol("mountPlayerButton")]
}
impl.Bind(ref.component("extension_ui")) {
    owns = [impl.glob("extension/src/ui/**")]
    code = [impl.symbol("startPopup")]
}
impl.Bind(ref.component("main_world")) {
    owns = [impl.glob("extension/src/main-world/**")]
}
impl.Bind(ref.component("service_worker")) {
    owns = [impl.glob("extension/src/background/**")]
    code = [impl.symbol("fetchServerHealth")]
}
impl.Bind(ref.component("server")) {
    owns = [impl.glob("server/**")]
    code = [impl.symbol("OriginCorsAccessMiddleware::__call__")]
}
impl.Bind(ref.invariant("origin_gate_on_every_request")) {
    verified_by = [impl.file("server/tests/test_origin_cors.py")]
}
impl.Bind(ref.decision("service_worker_is_server_gateway")) {
    verified_by = [impl.file("extension/test/boundary.test.ts")]
}
impl.Bind(ref.decision("no_server_host_permission")) {
    verified_by = [impl.symbol("manifest_has_no_server_host_permissions", "extension/test/manifest.test.ts")]
}
