// Only the explicitly selected Q20 owner preview uses these replacements.
// Exact text nodes keep the frozen template, destinations and styles intact.
const copy = [
  ['Đọc hết bài, thử đổi ngôn ngữ.', 'Đọc hết bài, thử nút ở cuối.'],
  ['Bản nội bộ trên máy Windows này. Khung 390 px mô phỏng chiều rộng, không thay cho điện thoại thật.',
    'Bản xem Q20 đã được duyệt để xem nội bộ trên máy Windows này. Khung 390 px không thay cho điện thoại thật.'],
  ['Chú ý thao tác bạn cần sau đoạn cuối. Chưa có lối tắt mới. Bạn có thể giữ nguyên, đề xuất đúng một thao tác hoặc để ngỏ.',
    'N20 đã xong: nút nằm ngay sau đoạn cuối. Sau khi đổi ngôn ngữ trong bài, thử “Quay lại” để về bản trước. Nếu mở bài thẳng từ trang này, nút là “Về trang trợ giúp”.'],
  ['Trang chủ, trang chờ và lỗi', 'G01–G03: các trang Q20 hiện tại'],
  ['. Đổi thiết bị, xem bố cục, ảnh tĩnh và phản hồi. Trong Menu, bật Giảm chuyển động để kiểm tra chế độ không hiệu ứng.',
    '. Đổi thiết bị để xem ảnh gốc và phần “Minh họa phản ứng” riêng. Trong Menu, bật “Giảm chuyển động” để xem chế độ ít chuyển động.'],
  ['. Chọn trạng thái lỗi trong G03. Lỗi tải ảnh của Trang chủ được kiểm tra riêng; liên kết này không làm hỏng ảnh trên Trang chủ.',
    '. Đây là mẫu thử G03, không phải lỗi đang xảy ra trên Trang chủ Q20.'],
  [', hai khổ 390 và 1440, tiếng Việt hoặc Anh. Đối chiếu bản cũ, ảnh mẫu 8894129 và phương án trực tiếp; các mẫu tham chiếu không đổi theo lựa chọn.',
    ', rồi chọn 390 hoặc 1440 px và tiếng Việt hoặc Anh. Bảng gồm bản cũ, ảnh mốc 8894129 và phương án thử.'],
  ['G02: so sánh A/B và khung rộng/cận. Windows dùng nền toàn chiều ngang ở 1440 px; Android giữ khung chân dung an toàn. Ở 320 px, khoảng trống quanh ảnh còn hạn chế.',
    'G01: điều hướng và bài đọc ở đầu trang này. G02: Trang chủ; G03: trang chờ và lỗi ở mục trên. Các phương án trong bảng chỉ để đối chiếu. G04–G10 là bản nháp nội bộ, còn cần chọn hướng thiết kế.'],
  ['Hướng dẫn Wallpaper và Character', 'Minh họa Wallpaper và Character'],
  ['. Nhánh này không phải bước đặt Wallpaper.', '. Character minh họa nhánh chọn nhân vật, không phải bước đặt hình nền.'],
  ['Chỉ minh họa những bước đã có bằng chứng. Không cài đặt, đổi hình nền hay chuyển sang thiết bị khác.',
    'Wallpaper minh họa các bước đã có chứng cứ trên Android và Windows; dừng trước khi xác nhận áp dụng. Hai bản minh họa đều có tiếng Việt và tiếng Anh, không cài đặt hay đổi hình nền thật.'],
  ['Trả lời trong cuộc trò chuyện riêng đã gửi bản xem. Trang này không gửi hay lưu nhận xét.',
    'Nếu có góp ý thêm, gửi trong cuộc trò chuyện riêng đã nhận bản xem. Trang này không lưu nhận xét hay nội dung duyệt. Không chia sẻ bản nội bộ ra ngoài.'],
  [' Không thêm lối tắt / Đề xuất một thao tác (nêu đích đến) / Để ngỏ.',
    ' Đã thêm nút sau đoạn cuối. Không cần duyệt lại N20 hay bản xem Q20.'],
  ['Từng phần:', 'Còn cần chọn hướng:'],
  [' Nêu tên phần rồi ghi Đồng ý / Cần sửa (ghi chỗ cần sửa) / Để ngỏ. Tách riêng bố cục G01–G10, chuyển động, bản dịch, hình ảnh và ghi công, hướng dẫn Wallpaper, nhánh Character.',
    ' Với G04–G10, nêu mã nhóm, phương án muốn giữ hoặc chỗ cần sửa. Nếu góp ý về Wallpaper hoặc Character, ghi riêng từng bản minh họa.'],
  ['Ví dụ cách ghi: “Cuối bài: [lựa chọn]. G02, bố cục Windows 1440 px: [nhận xét]. Character: [nhận xét].” Bạn có thể gửi từng phần. Không trả lời không có nghĩa là đồng ý.',
    'Ví dụ: “G05, khổ 390 px: giữ bố cục này, sửa phần trạng thái.” Có thể góp ý từng nhóm. Chưa phản hồi nghĩa là nhóm đó vẫn để ngỏ.'],
  ['Mục chưa đạt hoặc chưa chấm', 'Việc còn mở'],
  ['Đây là kết quả độc lập gần nhất cho từng phần, không phải điểm chấm lại trên bản cuối. Điểm không thay cho quyết định của bạn.',
    'Danh sách điểm bên dưới thuộc các đợt kiểm tra trước, không phải điểm Q20. Việc duyệt bản xem không thay cho kiểm tra trên thiết bị thật, xác minh quyền sử dụng hoặc quyết định phát hành.'],
  ['Quyền dùng và phát hành ảnh, ghi công và bước thiết lập thật chưa xác minh. Cặp ảnh Windows không chứng minh bàn tay di chuyển.',
    'Quyền sử dụng và phát hành ảnh, cùng cách ghi công, chưa xác minh. Ảnh và phim minh họa không chứng minh thao tác thật.'],
  ['Thiết bị thật: cài đặt, áp dụng hình nền, chạm/vuốt, bàn phím ảo, công nghệ hỗ trợ và chuyển qua QR.',
    'Kiểm tra trên trình duyệt Windows không thay cho thử trên thiết bị thật: cài đặt, áp dụng hình nền, chạm/vuốt, bàn phím ảo, công nghệ hỗ trợ và QR.'],
  ['Hiệu năng thực tế, máy chủ công khai, chi phí, phân phối và phát hành chưa xác minh. Chưa triển khai công khai.',
    'Chưa triển khai công khai. Máy chủ, hiệu năng thực tế, chi phí và phân phối vẫn cần xác minh trước khi phát hành.'],
  ['Điểm theo từng giao diện', 'Điểm từ các đợt trước'],
  ['Mở nhóm để xem điểm, đợt đánh giá và lý do còn mở. Điểm vượt ngưỡng không đồng nghĩa được phát hành.',
    'Mở từng nhóm để xem điểm và ghi chú. Nhãn “Lưu trữ trước Q20” chỉ kết quả cũ, không phải điểm chấm lại Q20.'],
  ['Bản Trang chủ và bài đọc: ', 'Phiên bản Trang chủ và bài đọc đang mở: '],
  ['. Dữ liệu dựng đối chiếu với hai biên bản nội bộ; chỉ truy cập cục bộ.', '. Chỉ xem cục bộ.'],
]

export function ownerQ20Copy(source) {
  if (typeof source !== 'string') throw new TypeError('Expected owner template text')
  const edits = copy.map(([before, after]) => {
    const key = '>' + before + '<'
    const start = source.indexOf(key)
    if (start === -1 || start !== source.lastIndexOf(key)) {
      throw new Error('Missing or repeated Q20 owner text: ' + before)
    }
    return {start:start+1, end:start+key.length-1, after}
  })
  // Apply against original offsets. New copy cannot affect another match.
  return edits.sort((a,b) => b.start-a.start).reduce(
    (result,{start,end,after}) => result.slice(0,start) + after + result.slice(end),source,
  )
}
