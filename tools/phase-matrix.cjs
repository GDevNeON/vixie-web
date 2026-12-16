// Private studies only. These fixtures never enter the Astro page tree or public feed.
const {chromium,local,out}=require('./phase-capture.cjs')
const fs=require('node:fs')
const studies=[
 ['Điều hướng và chân trang',1,'home','home','Mở menu, đổi ngôn ngữ rồi đóng bằng Escape. Thử đoạn giữa bài trên điện thoại và kiểm tra lại tiêu điểm.','menu'],
 ['Trang chủ',1,'home','home','Đọc trạng thái ngay sau lựa chọn thiết bị. Cuộn qua hai ảnh để đối chiếu ánh mắt và vị trí chạm.','dark-vi'],
 ['Tải cảnh, chờ và lỗi',1,'404','404','Ảnh tĩnh vẫn còn khi tải lỗi. Trang chờ giải thích nội dung đang chuẩn bị. Trang 404 ưu tiên Trợ giúp.','new-coming-soon','network'],
 ['Tính năng và thiết bị',2,'home','features','Trang cũ chỉ có câu chuyện trên Home. Đề xuất giữ cùng hải đăng, hai thao tác và một ảnh kết quả, rồi đặt phần khác biệt cạnh hướng dẫn.'],
 ['Tải ứng dụng',2,'explore','download','Bản cũ dùng /vi/explore/#download. Phase 1 có trang trạng thái riêng. Mẫu mở một phần bên dưới chỉ dùng thử bố cục. Chi tiết phiên bản, mã QR và chuyển thiết bị chờ đích tải thật.','transfer'],
 ['Khám phá và phát hành',3,'explore','index','Lọc theo thiết bị, giữ ví dụ bên cạnh danh sách tin. Chưa có tin kèm ngày đã xác minh.'],
 ['Tài liệu và tìm kiếm',3,'docs','search','Đưa thiết bị vào kết quả. Khi không tìm được bài, quay về chủ đề. Thử nội dung dài tại /vi/docs/reading/ trong bản nội bộ.','new-docs'],
 ['Trợ giúp, câu hỏi và sáng tạo',3,'docs','support','Chưa có trang riêng cho nhà sáng tạo. Đặt nhóm sự cố trước quy trình gửi nhân vật, tách tiền mua và quyền tác giả.'],
 ['Quyền riêng tư và điều khoản',3,'coming-soon','policy','Bản cũ chưa có hai văn bản này. Trang gần nhất là /vi/coming-soon/. Mẫu chỉ thử thứ tự đọc và lựa chọn, không thu dữ liệu.'],
 ['Dùng thử và tạo dáng',4,'demo','pose','Tách điều khiển xem khỏi công cụ tạo dáng. Giữ lối thoát khi mô hình không chạy được.']
]
const refs=[
 ['wallpaper_intro','Ritovex · Hero','Ảnh lệch bậc 7%, chữ bên trái. Lưới 5/7 đưa mép ảnh về khoảng 46%. Dùng cỡ heading 600 khi câu có dấu hoặc từ dài làm tiêu đề vượt ba dòng. Thêm lựa chọn và trạng thái trước ảnh để vẫn tìm thấy đường tải.'],
 ['companion_response','Ritovex · Articles','Ba ảnh ngang 7:5, trên điện thoại 2,06:1. Nhãn mô phỏng và mô tả thay ngày đăng. Điều khiển xem đặt dưới ảnh trước khi chạm để không che tay. Chưa có demo độc lập.'],
 ['device_comparison','Ritovex · Services','Hai lựa chọn thay bốn dịch vụ. Hình nằm giữa hai dòng phía phải. Trên điện thoại ảnh đi sau cả hai lựa chọn để so sánh thao tác.'],
 ['wallpaper_setup','Ritovex · Process','Ba bước đánh số bên phải, bỏ biểu tượng trang trí. Ảnh kết quả bổ sung nằm dưới lời dẫn trên desktop và sau bước ba trên mobile.'],
 ['cost_and_download','Obvia · Contact','Giữ đường kẻ và trạng thái bên phải. Dùng cỡ heading lớn nhất, liên kết chữ và nền giấy. Câu tiếng Việt xuống hai dòng ở màn hình hẹp.'],
 ['site_footer','Ritovex · Footer','Trợ giúp thay đăng ký email. Bốn nhóm chuyển sang hai cột khi thiếu chỗ, giữ vùng chạm 48 px. Logo nguyên tỷ lệ 530/170 cao hơn mẫu.']
]
const concept={
 features:['Hai cách tương tác','Android · Chạm vào tay','Windows · Nhấp bằng chuột','Khi nghỉ · Nhân vật nhường chỗ cho các biểu tượng','Đối chiếu cách đặt hình nền'],
 transfer:['Chuyển sang điện thoại','Android · Đã mở tải','Windows · Tạm dừng tải','Phiên bản và yêu cầu hệ thống','Chia sẻ liên kết · Mã QR'],
 index:['Cập nhật phát hành','Tất cả thiết bị     /     Android     /     Windows','Chưa có thông tin phát hành được xác nhận.','Xóa bộ lọc','Xem ví dụ tương tác'],
 search:['Tìm hướng dẫn','Tìm kiếm     /     Hình nền Android','Android · Đưa nhân vật về màn hình của bạn','Chuẩn bị     /     Chọn nhân vật     /     Kiểm tra kết quả','Không thấy bài phù hợp? Xem tất cả chủ đề.'],
 support:['Bạn cần trợ giúp gì?','Không thấy giao dịch đã mua','Yêu cầu hoàn tiền','Báo cáo vi phạm bản quyền','Đưa nhân vật lên Vixie','Kiểm tra quyền sử dụng, che thông tin riêng tư rồi gửi bản xem trước.'],
 policy:['Quyền riêng tư','Văn bản     /     Quyền riêng tư     /     Điều khoản','Ngày hiệu lực chưa xác nhận','Đo lường tùy chọn','Từ chối     /     Xem lại lựa chọn','Tiếp tục đến trang tải'],
 pose:['Tạo dáng','Không tải được mô hình. Bạn vẫn có thể xem hình tĩnh.','Xem lại     /     Dừng xem     /     Thoát','Khớp tay     /     Thu nhỏ     /     Phóng to','Trở về hình nền']
}
async function capture(b,width){
 const p=await b.newPage({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'})
 await local(p)
 await p.goto('http://vixie.test/vi/')
 await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.querySelectorAll('img.wallpaper')].map(el=>{el.loading='eager';return el.decode()}))})
 const hd=await p.locator('[data-full-android]').getAttribute(width===390?'data-full-android':'data-full-windows')
 await p.route(new URL(hd,p.url()).href,r=>r.abort())
 await p.locator('[data-play]').click()
 await p.waitForSelector('[data-message]:not(:empty)')
 await p.waitForTimeout(250)
 await p.locator('.moments article').first().screenshot({path:out+'network'+width+'.jpg'})
 await p.evaluate(()=>window.scrollTo(0,0))
 await p.addStyleTag({content:'.study{display:grid;grid-template-columns:5fr 6fr;gap:var(--space-6);align-items:center}.study p{padding-block:var(--space-4);border-top:1px solid var(--color-divider)}.study h1{margin-block:var(--space-6)}.study .scene{max-width:100%}.study .wallpaper_contact .art{margin-inline:auto}@media(max-width:760px){.study{grid-template-columns:1fr}}'})
 for(const [key,items] of Object.entries(concept)){
  await p.evaluate(({key,items})=>{
   const main=document.querySelector('main')
   window.framesForStudy??=['.wallpaper_contact','.wallpaper_dozing','.quiet_workspace','.wallpaper_applied'].map(s=>document.querySelector(s))
   const group=document.createElement('section')
   group.className='study'
   const text=document.createElement('div')
   text.innerHTML='<span class="label"></span>'
   text.firstChild.textContent='Mẫu bố cục nội bộ · Phase '+(key==='pose'?4:['transfer','features'].includes(key)?2:3)
   group.append(text)
   const reading=document.createElement('div')
   items.forEach((line,i)=>{
    const element=document.createElement(i===0?'h1':'p')
    element.textContent=line
    if(i===1||i===items.length-1)element.style.fontWeight='600'
    ;(i<3?text:reading).append(element)
   })
   if(['search','policy','support'].includes(key))group.append(reading)
   else{
    text.append(reading)
    const scene=window.framesForStudy[{features:0,transfer:1,index:2,pose:3}[key]].cloneNode(true)
    scene.querySelectorAll('script').forEach(s=>s.remove())
    group.append(scene)
   }
   main.replaceChildren(group)
  },{key,items})
  await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.querySelectorAll('img.wallpaper')].map(i=>i.decode()))})
  await p.locator('main').screenshot({path:out+'new-'+key+width+'.jpg',quality:89})
 }
 await p.close()
}
function index(){
 const image=(file,label)=>'<figure><figcaption>'+label+'</figcaption><a href="'+file+'.jpg"><img loading="lazy" src="'+file+'.jpg" alt="'+label+'"></a></figure>'
 const pair=(a,b,caption)=>'<div class="pair">'+image(a,caption+' · 1440 px')+image(b,caption+' · 390 px')+'</div>'
 let html='<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VixieAI · Đối chiếu nội bộ</title><style>body{font:1rem/1.6 system-ui;background:#f7f7f5;color:#101010;margin:4% auto;padding:0 4%;max-width:1440px}h1{font-size:clamp(2.5rem,5.3vw,5.125rem);letter-spacing:-.05em;line-height:1.1}p{max-width:65ch}section{padding:3rem 0;border-top:1px solid #c9c9c5}.pair{display:grid;grid-template-columns:3fr 1fr;gap:1.5rem;align-items:start}figure{margin:0}a{color:#006f9b;display:inline-block;padding:.75rem 0}img{width:100%;display:block}figure a{max-height:75vh;overflow:auto;width:100%}summary{cursor:pointer;padding:1rem 0}details+details{border-top:1px solid #c9c9c5}@media(max-width:760px){.pair{grid-template-columns:1fr}}</style><body><main><p>VixieAI · Phase 1 · Bản riêng tư</p><h1>Đối chiếu bố cục</h1><p>Bản cũ aec4c95 và đề xuất. Chọn ảnh để xem ở kích thước gốc. Phase 2 đến 4 chỉ là bài thử bố cục, mọi trạng thái mở hoặc tạm dừng tải trong đó đều là ví dụ.</p>'
 for(const [name,phase,old,key,notes,...more] of studies){
  html+='<details><summary>Phase '+phase+' · '+name+'</summary><p>'+notes+'</p>'
  for(const width of [1440,390])html+='<div class="pair" style="grid-template-columns:repeat(2,minmax(0,1fr))">'+image('old-'+old+width,'aec4c95 · '+width+' px')+image('new-'+key+width,'Đề xuất · '+width+' px')+'</div>'
  for(const extra of more){
    const prefix=extra==='transfer'?'new-transfer':extra
    html+=pair(prefix+1440,prefix+390,extra==='transfer'?'Mẫu mở một phần':extra==='network'?'Lỗi kết nối':extra==='menu'?'Menu':extra==='dark-vi'?'Giao diện tối':'Trang chờ')
  }
  html+='</details>'
 }
 html+='<section><h2>Khung hình mở đầu</h2><p>Ưu tiên toàn cảnh tách nền giấy để không che mắt, bàn tay và biểu tượng. Bản tràn chiều rộng có vùng chữ riêng nhưng khó giữ hải đăng và điểm chạm trên màn hình dọc. Cận cảnh hợp với phần phản ứng hơn. Chưa duyệt cách cắt ảnh, phương án cuối bài đọc hoặc Live2D.</p>'
 for(const style of ['paper','wide'])for(const crop of ['whole','detail'])html+=pair(style+'-'+crop+1440,style+'-'+crop+390,(style==='paper'?'Giấy':'Tràn chiều rộng')+' · '+(crop==='whole'?'Toàn cảnh':'Cận cảnh'))
 html+='</section><section><h2>Tham chiếu và bản dựng</h2><p>Mỗi cặp dùng cùng chiều rộng. Bên trái là ảnh mẫu, bên phải là bản dựng. Phần xám đánh dấu chênh lệch chiều cao.</p>'
 for(const [id,label,reason] of refs)html+='<h3>'+label+'</h3><p>'+reason+'</p>'+pair('pair-'+id+1440,'pair-'+id+390,label)
 html+='</section><section><h2>Kiểm tra đọc</h2>'+image('reading390','Bài đọc trên điện thoại')+pair('dark-en820','dark-en390','Tiếng Anh · chế độ tối').replace('1440 px','820 px')+'<a href="geometry.json">Đo bố cục và phông chữ</a> · <a href="behavior.json">Kiểm tra chuyển động và tương tác</a></section></main></body></html>'
 fs.writeFileSync(out+'index.html',html)
}
;(async()=>{const b=await chromium.launch();try{for(const width of [390,1440])await capture(b,width);index()}finally{await b.close()}})()
