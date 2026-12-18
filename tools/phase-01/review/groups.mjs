// G01 and G03–G10: local, authored comparison fixtures, not product features.
export const groups = [
  {id:'G01',name:'Navigation',route:'docs-reading',old:'/en/docs/', gap:'Old Docs shell. No comparable dock or preserved article step.'},
  {id:'G02',name:'Home',route:'home',old:'/en/',gap:'Reconstructed from the original hero markup.'},
  {id:'G03',name:'Recovery',route:'404',old:'/en/404/',gap:'Old 404 exists; there is no matching inline retry and release-state comparison.'},
  {id:'G04',name:'Features',route:'home',old:'/en/#presence',gap:'Closest historical entry: the Home presence story. No equivalent cross-device page.'},
  {id:'G05',name:'Download',route:'download',old:'/en/explore/#download',gap:'Historical download was embedded in Explore; no standalone route.'},
  {id:'G06',name:'Explore',route:'explore',old:'/en/explore/',gap:'Historical Explore exists; the dated guide filter has no equivalent.'},
  {id:'G07',name:'Docs',route:'docs',old:'/en/docs/',gap:'Historical Docs exists; no equivalent recoverable search with a stable reading step.'},
  {id:'G08',name:'Help and creators',route:'docs',old:'/en/docs/',gap:'Closest historical entry: Docs. No dedicated help split or creator handoff.'},
  {id:'G09',name:'Policies',route:'coming-soon',old:'/en/coming-soon/',gap:'Closest historical entry: the waiting route. No comparable policy choices.'},
  {id:'G10',name:'Demo',route:'demo',old:'/en/demo/',gap:'Historical demo exists. The old interactive runtime is not loaded.'},
];
export const groupIds = groups.map(g => g.id);
export const fixtureModes = ['minimum','normal','long','failed'];
export function validateManifest(entries) {
  const ids = entries.map(g => g.id);
  if (ids.some((id, i) => id !== groupIds[i]) || new Set(ids).size !== 10 || ids.length !== 10)
    throw Error('Missing, duplicate or unsorted review groups');
  if (entries.some(g => !g.name || !g.route || !g.old || !g.gap))
    throw Error('Incomplete review reference');
}

const titles = {
  G01:['Navigation from a guide','Điều hướng từ bài hướng dẫn'],
  G03:['Recover and continue','Khôi phục và tiếp tục'],
  G04:['Touch on Android, click on Windows','Chạm trên Android, nhấp trên Windows'],
  G05:['Check download availability','Kiểm tra tình trạng bản tải'],
  G06:['Find the guide for an update','Tìm hướng dẫn theo bản cập nhật'],
  G07:['Find a step in the guides','Tìm bước trong hướng dẫn'],
  G08:['Find the right kind of help','Tìm nơi hỗ trợ phù hợp'],
  G09:['Choose what to share','Chọn thông tin muốn chia sẻ'],
  G10:['Try and leave the scene','Thử cảnh và thoát'],
};
const releaseExamples=[
  {id:'wallpaper',code:'A2',date:'2026-09-14',os:'android',title:'androidGuide',headers:['step1','step2','step3'],
    steps:['verifiedStep1','verifiedStep2','verifiedStep3'],extra:['checkThumbnails','applyNotice','reviewReturn']},
  {id:'windows-status',code:'W1',date:'2026-09-08',os:'windows',title:'windowsGuide',headers:['windowsTitle1','windowsTitle2','windowsTitle3'],
    steps:['windowsStep1','windowsStep2','windowsStep3'],extra:['windowsExtra1','windowsExtra2','windowsExtra3']},
  {id:'thumbnail',code:'A1',date:'2026-08-20',os:'android',title:'thumbnailTitle',headers:['thumbnailTitle','step2','step3'],
    steps:['checkThumbnails','verifiedStep2','verifiedStep3'],extra:['verifiedStep1','applyNotice','reviewReturn']},
];
const words = {
  exampleRecord:['Redacted creator example','Ví dụ hồ sơ sáng tạo đã ẩn thông tin'],
  exampleWork:['Work: Tide Window (fictional); origin: self-authored; scope: wallpaper preview only.','Tác phẩm: Cửa sổ biển (giả định); nguồn: tự sáng tác; phạm vi: chỉ xem trước hình nền.'],
  exampleRedacted:['Creator: [removed]. Contact: [removed]. No attachments.','Người sáng tạo: [đã ẩn]. Liên hệ: [đã ẩn]. Không có tệp đính kèm.'],
  exampleNext:['Review the name, origin and intended use. Remove private details before sharing through an approved channel.','Kiểm tra tên, nguồn gốc và mục đích sử dụng. Xóa thông tin riêng tư trước khi chia sẻ qua kênh được cho phép.'],
  reviewRecord:['Preview the redacted record','Xem hồ sơ đã ẩn thông tin'],
  draftPrivacy:['This example illustrates an optional choice. No measurement is collected by this board.','Ví dụ này minh họa một lựa chọn tùy ý. Bảng này không thu thập dữ liệu đo lường.'],
  draftTerms:['This example offers no public installer, account access or service commitment. It is not a terms-of-use agreement.','Ví dụ này không cung cấp trình cài đặt công khai, truy cập tài khoản hoặc cam kết dịch vụ. Đây không phải thỏa thuận sử dụng.'],
  draftLong:['You can continue to the local download status without optional measurement. Leaving it off does not hide device information, guidance or availability.','Bạn vẫn có thể xem tình trạng bản tải nội bộ khi tắt đo lường tùy chọn. Lựa chọn này không ẩn thông tin thiết bị, hướng dẫn hoặc tình trạng bản tải.'],
  draftLocal:['Declined for this view only. The preference could not be saved. Nothing is collected.','Đã từ chối trong lượt xem này. Không lưu được lựa chọn. Không thu thập dữ liệu.'],
  draftBlocked:['Storage is unavailable in this example. Measurement remains off.','Bộ nhớ không khả dụng trong ví dụ này. Đo lường vẫn tắt.'],
  zoom:['Preview zoom','Thu phóng bản xem trước'],
  editor:['Local framing editor','Chỉnh khung hình nội bộ'],
  framing:['Crop position','Vị trí cắt ảnh'],
  center:['Center','Giữa'],
  left:['Left','Trái'],
  right:['Right','Phải'],
  editorNote:['Edits affect this still only. The note lasts for this visit. Nothing changes your wallpaper.','Chỉ ảnh tĩnh này thay đổi. Ghi chú chỉ giữ trong lượt xem này. Hình nền của máy không đổi.'],
  exit:['Leave the preview','Rời bản xem trước'],
  resume:['Resume this example','Tiếp tục ví dụ'],
  transferLong:['Version, signing status, release channel and download size are all unconfirmed for this device. You can still open the setup guide.','Chưa xác nhận phiên bản, chữ ký, kênh phát hành và dung lượng bản tải cho thiết bị này. Bạn vẫn có thể mở hướng dẫn thiết lập.'],
  verifiedStep1:['In the Android preview, open Library, then choose Wallpaper.','Trong bản xem trước Android, mở Library rồi chọn Wallpaper.'],
  verifiedStep2:['Open the item’s Detail view. This example stops before Apply wallpaper.','Mở Detail của mục. Ví dụ này dừng trước bước Apply wallpaper.'],
  verifiedStep3:['Check the item details before leaving the preview. No wallpaper has changed.','Kiểm tra thông tin mục rồi rời bản xem trước. Hình nền chưa thay đổi.'],
  windowsStep1:['Choose Windows to check availability for that device.','Chọn Windows để xem tình trạng bản tải cho thiết bị này.'],
  windowsStep2:['Read the release information before looking for an installer. Nothing is available from this example.','Đọc thông tin phát hành trước khi tìm trình cài đặt. Ví dụ này không cung cấp tệp tải.'],
  windowsStep3:['Return to the device status or open Help if you could not find a guide.','Quay lại tình trạng thiết bị hoặc mở Trợ giúp nếu chưa tìm được hướng dẫn.'],
  checkThumbnails:['Check each item thumbnail before opening Detail. Confirm that you are in Wallpaper, not Character.','Kiểm tra ảnh thu nhỏ trước khi mở Detail. Hãy chọn Wallpaper, không chọn Character.'],
  matchReview:['Example guide for','Hướng dẫn minh họa cho'],
  recoverStep:['Clear and return to the active step','Xóa tìm kiếm và quay về bước đang đọc'],
  stillReady:['Review still ready. No transfer ran.','Ảnh tĩnh đã sẵn sàng. Không có lượt truyền tệp.'],

  thumbnailTitle:['Check wallpaper thumbnails','Kiểm tra ảnh thu nhỏ hình nền'],
  notice:['Private proposal. No live service.','Bản đề xuất nội bộ. Không có dịch vụ trực tuyến.'],
  history:['Historical gap','Chưa có bản đối chiếu cũ'],
  closest:['Closest original entry','Điểm vào tương ứng gần nhất'],
  refs:['Captured 8894129 · Light','Ảnh lưu 8894129 · Sáng'],
  fixture:['Example state','Trạng thái minh họa'],
  minimum:['Minimal','Tối giản'], normal:['Typical','Thông thường'], long:['Long labels','Nhãn dài'], failed:['Failure','Lỗi'],
  options:['Choices and recovery','Thao tác và khôi phục'],
  openTopics:['Open topics','Chủ đề đang mở'],
  step1:['1. Open Library and Wallpaper','1. Mở Library và chọn Wallpaper'],
  step2:['2. Open Wallpaper Detail','2. Mở Detail của hình nền'], step3:['3. Review and leave','3. Kiểm tra rồi rời bản xem trước'],
  windowsTitle1:['1. Select Windows','1. Chọn Windows'],
  windowsTitle2:['2. Read the release status','2. Đọc tình trạng phát hành'],
  windowsTitle3:['3. Return to Help or Download','3. Quay về Trợ giúp hoặc Download'],
  longDetail:['Read the wallpaper details before opening the system setup','Đọc chi tiết hình nền trước khi mở màn hình thiết lập của hệ thống'],
  longWindows:['Check signing, availability and the release channel before looking for an installer','Kiểm tra chữ ký, tình trạng phát hành và kênh tải trước khi tìm trình cài đặt'],
  applyNotice:["Apply wallpaper opens the app’s settings for this wallpaper. Nothing is applied in this example.",'Nút “Apply wallpaper” mở phần cài đặt hình nền trong ứng dụng. Ví dụ này không đổi hình nền.'],
  reviewReturn:['You can return to the Wallpaper library and preview another item without changing the device.','Bạn có thể quay lại thư viện Hình nền và xem mục khác mà không thay đổi thiết bị.'],
  windowsExtra1:['The Windows selection changes which release status and help you see. No installer is triggered.','Lựa chọn Windows đổi tình trạng phát hành và mục trợ giúp hiển thị. Không mở trình cài đặt.'],
  windowsExtra2:['If signing or release availability is not confirmed, stop at the status page rather than downloading a different package.','Nếu chưa xác nhận chữ ký hoặc tình trạng phát hành, hãy dừng ở trang trạng thái thay vì tải gói khác.'],
  windowsExtra3:['The public Windows setup steps remain unconfirmed. Read Help before altering device settings.','Các bước thiết lập Windows công khai chưa được xác nhận. Đọc Trợ giúp trước khi đổi cài đặt thiết bị.'],
  localCaption:['Local framing note','Ghi chú khung hình nội bộ'],
  resetFraming:['Reset crop and note','Đặt lại khung và ghi chú'],
  editorLong:['Zoom in to inspect the hand, face and app row. The note lasts for this visit. This preview does not load a model or change your wallpaper.','Thu phóng để xem bàn tay, khuôn mặt và hàng ứng dụng. Ghi chú chỉ giữ trong lượt xem này. Bản xem không tải mô hình hay đổi hình nền.'],
  sampleRelease:['Fixture release','Bản phát hành minh họa'], returnStep:['Return to this step','Quay lại bước này'],
  sheet:['Navigation and language','Điều hướng và ngôn ngữ'],
  related:['Guides, release status and support','Hướng dẫn, tình trạng bản tải và hỗ trợ'],
  paused:['Paused in this example. No installer is available.','Tạm dừng trong ví dụ này. Chưa có trình cài đặt.'],
  closed:['Closed in this example. No release is implied.','Chưa mở tải trong ví dụ này. Đây không phải bản phát hành.'],
  stopped:['Canceled. The still image remains available.','Đã hủy. Bạn vẫn xem được ảnh tĩnh.'],
  loadingTitle:['Loading preview','Đang tải ảnh xem trước'],
  loadingChoices:['The still stays visible. You can stop loading.','Ảnh tĩnh vẫn hiển thị. Bạn có thể dừng tải.'],
  transfer:['Version and size','Phiên bản và dung lượng'],
  exampleCount:['Matching examples','Ví dụ phù hợp'],
  androidGuide:['Preview a wallpaper in Library','Xem trước hình nền trong Library'],
  windowsGuide:['Check the Windows download status','Kiểm tra bản tải Windows'],
  reasonLoading:['Loading','Đang tải'], reasonFailed:['Connection error','Lỗi kết nối'],
  reasonClosed:['Closed','Chưa mở'], reasonMissing:['Not found','Không tìm thấy'],
  reasonCanceled:['Canceled','Đã hủy'], reasonReady:['Ready','Sẵn sàng'],
  noUpdates:['No updates match. Clear the device filter to see other examples.','Không có bản cập nhật phù hợp. Xóa bộ lọc thiết bị để xem các ví dụ khác.'],
  failure:['The simulated request failed. Try again or open Help.','Yêu cầu mô phỏng gặp lỗi. Thử lại hoặc mở Trợ giúp.'],
  retryOk:['Retry complete. Still image ready.','Đã thử lại. Ảnh tĩnh đã sẵn sàng.'],
  help:['Help and recovery','Trợ giúp và khôi phục'],
  status:['Status details','Chi tiết tình trạng'],
  low:['No version, file size or transfer has been confirmed.','Chưa xác nhận phiên bản, dung lượng hoặc lượt tải.'],
  hold:['Pause this example','Tạm dừng ví dụ'], share:['Local preview link','Liên kết xem nội bộ'],
  shareScope:['Opens only on this computer. The link keeps the language and device, not the paused state. It does not transfer to another device or start an installer.','Chỉ mở trên máy này. Liên kết giữ ngôn ngữ và thiết bị, không giữ trạng thái tạm dừng. Không chuyển sang thiết bị khác hay mở trình cài đặt.'],
  shareOpen:['Open local preview in a new tab','Mở bản xem nội bộ trong tab mới'],
  setupAndroid:['Open the Android setup guide','Mở hướng dẫn thiết lập Android'],
  setupWindows:['See Windows pre-installation checks','Xem kiểm tra trước khi cài Windows'],
  latest:['Example updates','Bản cập nhật minh họa'],
  filter:['Filter by device','Lọc theo thiết bị'], clear:['Clear filter','Xóa bộ lọc'], all:['All devices','Mọi thiết bị'],
  clearSearch:['Clear search','Xóa từ tìm kiếm'],
  noMatch:['No matching guides. Clear the search to continue.','Không có hướng dẫn phù hợp. Xóa từ tìm kiếm để tiếp tục.'],
  search:['Find a guide step','Tìm bước hướng dẫn'], contents:['Contents','Mục lục'],
  current:['Current step','Bước đang đọc'],
  longStep:['Check wallpaper permissions after changing devices or restoring the last saved wallpaper','Kiểm tra quyền đặt hình nền sau khi đổi thiết bị hoặc khôi phục hình nền đã lưu lần trước'],
  missing:['Missing purchase','Không tìm thấy giao dịch'], refund:['Refund question','Câu hỏi hoàn tiền'], rights:['Copyright concerns','Vấn đề bản quyền'],
  missingBody:['Check your order history before asking for help. Remove account details from any example.','Kiểm tra lịch sử đơn hàng trước khi yêu cầu trợ giúp. Không để lộ thông tin tài khoản trong ví dụ.'],
  refundBody:['Use the store that handled the original payment. This fixture sends no request.','Dùng cửa hàng đã xử lý giao dịch. Bản minh họa này không gửi yêu cầu.'],
  rightsBody:['Name the material and where it appears. Do not attach proofs or personal information here.','Nêu tên nội dung và vị trí xuất hiện. Không đính kèm giấy tờ hoặc thông tin cá nhân ở đây.'],
  creatorBody:['Describe the material you own. Remove names, contact details and account numbers before sharing.','Mô tả nội dung bạn sở hữu. Xóa tên, thông tin liên hệ và số tài khoản trước khi chia sẻ.'],
  decline:['Decline optional measurement','Từ chối đo lường tùy chọn'],
  declined:['Example saved: optional measurement declined. Nothing is collected.','Đã lưu lựa chọn minh họa: từ chối đo lường tùy chọn. Không thu thập dữ liệu.'],
  policy:['Draft only. This is not a published policy.','Bản nháp nội bộ. Đây không phải chính sách đã công bố.'],
  noChoice:['Optional measurement is off. No choice saved in this example.','Đo lường tùy chọn đang tắt. Chưa lưu lựa chọn trong ví dụ này.'],
  model:['Model failed in this example. The still image remains available.','Mô hình lỗi trong ví dụ này. Bạn vẫn xem được ảnh tĩnh.'],
  play:['Try the sample scene','Thử cảnh minh họa'], stop:['Stop and return to still','Dừng và về ảnh tĩnh'],
  detail:['Detail size','Mức chi tiết'], pausedScene:['Still image. No model loaded.','Ảnh tĩnh. Không tải mô hình.'],
  used:['Example updated','Đã cập nhật ví dụ'],
};

const node = (tag, attrs = {}, ...children) => {
  const n = document.createElement(tag);
  for (const [key,value] of Object.entries(attrs)) if (value != null) n.setAttribute(key,value);
  n.append(...children.flat().filter(v => v != null));
  return n;
};

export function mountGroup(group, kind, width, settings, deps) {
  const { en,vi,available } = deps;
  const old = groups.find(g => g.id === group);
  const app = { group, kind, width, mode:'normal', os:null, mount:null };
  const side = () => app.os ?? (settings.os !== 'auto' ? settings.os : width === 390 ? 'android' : 'windows');
  const name = os => os === 'android' ? 'Android' : 'Windows';
  const label = key => words[key][settings.locale === 'vi' ? 1 : 0];
  const title = () => titles[group]?.[settings.locale === 'vi' ? 1 : 0] ?? old.name;
  const t = (key, os = side()) => (settings.locale === 'vi' ? vi : en)['phase.' + key].replace('{os}',name(os));
  const go = (id, state='proposal') => '/?group=' + id + '&kind=' + state + '&width=' + width;
  const p = value => node('p',{},value);
  const h = value => node('h2',{},value);
  const button = (str,fn,attrs={}) => {
    const el = node('button',{type:'button',...attrs},str);
    el.addEventListener('click',fn);
    return el;
  };
  const link = (str,url,attr={}) => node('a',{href:url,...attr},str);
  const state = (str='') => node('p',{class:'fixture-status',role:'status'},str);
  const note = (str,msg) => node('details',{},node('summary',{},str),p(msg));
  const focus = target => {target.tabIndex = -1; target.focus();};
  const choices = (text,options,initial,fn,key) => {
    const select = node('select',{'data-test':key});
    for (const [value,label] of options) select.append(node('option',{value},label));
    select.value = initial;
    select.addEventListener('change',()=>fn(select.value));
    return node('label',{class:'field'},text,select);
  };
  const shot = (os, key, alt) => available[os + '-' + key]
    ? node('img',{src:'/still-' + os + '-' + key + '.webp',alt,width:840,height:600,loading:'lazy'})
    : p(t('imageError'));


  function recovery() {
    const states={
      loading:label('loadingChoices'), failed:label('failure'), closed:label('closed'), missing:t('missing'),
      canceled:label('stopped'), ready:label('stillReady'),
    };
    let active=app.mode==='failed'?'failed':app.mode==='minimum'?'closed':'loading';
    const result=state();
    const still=shot(side(),'contact_before',t('beforeAlt'));
    const heading=h('');
    const titles={loading:label('loadingTitle'),failed:t('previewHelp'),closed:t('closed'),missing:t('notFound'),canceled:t('cancel'),ready:t('ready')};
    const reasons=Object.keys(titles).map(key=>[key,label('reason'+key[0].toUpperCase()+key.slice(1))]);
    const chooser=choices(label('status'),reasons,active,value=>{active=value;paint();},'reason');
    const retry=button(t('retry'),()=>{active='ready';paint();help.focus();},{'data-test':'recover'});
    const cancel=button(t('cancel'),()=>{active='canceled';paint();retry.focus();},{'data-test':'primary'});
    const help=link(t('openHelp'),go('G08'));
    const home=link(t('home'),'/?cell=A-wide&width='+width);
    const actions=node('div',{class:'fixture-actions'},cancel,retry);
    const figure=node('div',{class:'recovery-still'},still);
    const explanatory=app.mode==='long'?p(label('transferLong')):null;
    const block=node('div',{class:'fixture-layout'},node('div',{},chooser,heading,result,explanatory,actions),figure);
    const dock=node('div',{class:'fixture-dock'},home,help,link(t('download'),go('G05')+'#'+side()));
    function paint() {
      chooser.querySelector('select').value=active;
      const missing=active==='missing';
      heading.textContent=missing&&side()==='android'?t('androidMissing'):titles[active];
      result.textContent=states[active];
      retry.disabled=!['failed','canceled'].includes(active);
      cancel.disabled=active!=='loading';
      actions.hidden=figure.hidden=missing;
      home.hidden=!missing;
      if(explanatory)explanatory.hidden=missing;
      block.classList.toggle('recovery-error',missing);
    }
    paint();
    return [block,dock];
  }

  function download() {
    if (['android','windows'].includes(location.hash.slice(1))) app.os ??= location.hash.slice(1);
    const paused = new Set(app.mode==='failed'?[side()]:[]);
    const os = state();
    const version = note(label('transfer'),label(app.mode==='long'?'transferLong':'low'));
    const devices=node('dl',{class:'fixture-device-status'});
    const line=device=>paused.has(device)?label('paused'):app.mode==='minimum'?label('closed'):t('pending',device);
    const share = note(label('share'),label('shareScope'));
    const address = node('input',{readonly:'','aria-label':label('share'),'data-test':'share-address'});
    const openPreview = link(label('shareOpen'),'#',{'data-test':'share-open',target:'_blank',rel:'noopener noreferrer'});
    const help = link(label(side()==='windows'?'setupWindows':'setupAndroid'),go('G07'));
    const pause = button('',()=>{const device=side();if(paused.has(device))paused.delete(device);else paused.add(device);paint();},
      {'data-test':'pause'});
    const selector = choices(t('platform'),[['android','Android'],['windows','Windows']],side(),value=>{app.os=value;paint();},'primary');
    function paint() {
      const device=side(), on=paused.has(device);
      pause.textContent=label(on?'resume':'hold');
      pause.disabled=app.mode==='minimum';
      pause.setAttribute('aria-pressed',String(on));
      os.textContent=name(device)+' · '+line(device);
      devices.replaceChildren(...['android','windows'].flatMap(item=>[node('dt',{},name(item)),node('dd',{'data-device-status':item},line(item))]));
      address.value = location.origin + go('G05') + '&locale=' + settings.locale + '#' + device;
      openPreview.href = address.value;
      help.href = go('G07') + '&locale=' + settings.locale + '#' + device;
      help.textContent=label(device==='windows'?'setupWindows':'setupAndroid');
    }
    address.addEventListener('focus',()=>address.select());
    share.append(address,openPreview);
    paint();
    return [node('div',{class:'fixture-layout'},node('div',{},selector,os,node('div',{class:'fixture-actions'},pause,help)),
      node('div',{class:'fixture-sheet'},h(label('status')),devices,version,share))];
  }

  function explore() {
    const rows=node('ol',{class:'fixture-list'});
    const result=state();
    const visual=node('div',{class:'explore-visual'});
    let filter=app.mode==='failed'?'windows':'all';
    const options=[['all',label('all')],['android','Android'],['windows','Windows']];
    const control=choices(label('filter'),options,filter,value=>{filter=value;render();},'primary');
    const reset=button(label('clear'),()=>{filter='all';control.querySelector('select').value=filter;render();},{'data-test':'recover'});
    function render() {
      const data=releaseExamples.slice(0,app.mode==='minimum'||app.mode==='failed'?1:3).filter(item=>filter==='all'||item.os===filter);
      rows.replaceChildren(...data.map(item=>node('li',{},node('time',{datetime:item.date},item.date),
        h(label('sampleRelease')+' '+item.code+' · '+name(item.os)+' · '+label(app.mode==='long'&&item.id==='wallpaper'?'longDetail':item.title)),
        p(label(item.steps[0])),link(t('seeGuide'),go('G07')+'#'+item.id+'-step-1'))));
      result.textContent=data.length?label('exampleCount')+' · '+data.length:label('noUpdates');
      visual.replaceChildren(...(data.length?[shot(data[0].os,'quiet_workspace',t('quietAlt',data[0].os))]:[]));
    }
    render();
    return [control,reset,result,node('div',{class:'fixture-layout'},node('article',{},h(label('latest')),rows),
      visual)];
  }

  function docs() {
    const fragment=location.hash.slice(1);
    if (['android','windows'].includes(fragment)) app.os ??= fragment;
    const picked=releaseExamples.find(item=>fragment.startsWith(item.id+'-'));
    app.os ??= picked?.os;
    const guide=picked??releaseExamples.find(item=>item.os===side());
    const headingKeys=guide.headers;
    const ids=headingKeys.map((_,i)=>guide.id+'-step-'+(i+1));
    let active=ids.includes(app.activeStep)?app.activeStep:ids.includes(fragment)?fragment:ids[0];
    const result=state();
    const input=node('input',{type:'search','data-test':'primary','aria-label':label('search')});
    const list=node('ul',{class:'fixture-list'});
    function setStep(id) { active=app.activeStep=id; }
    function syncHashStep() {
      const id=location.hash.slice(1);
      if(!ids.includes(id)||id===active)return false;
      setStep(id);
      return true;
    }
    const reset=button(label('recoverStep'),()=>{
      syncHashStep();
      input.value='';find();focus(document.getElementById(active));
    },{'data-test':'recover'});
    const steps=headingKeys.map((k,i)=>node('section',{id:ids[i],tabindex:-1},
      h(label(app.mode==='long'&&i===2?(guide.os==='windows'?'longWindows':'longDetail'):k)),p(label(guide.steps[i]))));
    const names=headingKeys.map((k,i)=>label(app.mode==='long'&&i===2?(guide.os==='windows'?'longWindows':'longDetail'):k));
    function find() {
      const q=input.value.trim().toLocaleLowerCase(settings.locale);
      const ranked=app.mode==='minimum'?[ids.indexOf(active)]:[0,1,2];
      const indexes=ranked.filter(i=>names[i].toLocaleLowerCase(settings.locale).includes(q));
      list.replaceChildren(...indexes.map(i=>{
        const jump=link(names[i],'#'+ids[i],{'data-step':ids[i]});
        jump.addEventListener('click',e=>{e.preventDefault();setStep(ids[i]);history.replaceState(null,'','#'+ids[i]);focus(steps[i]);});
        return node('li',{},jump);
      }));
      result.textContent=indexes.length?label('contents')+' · '+indexes.length+' · '+name(guide.os)+' · '+label('sampleRelease')+' '+guide.code:label('noMatch');
    }
    if(app.mode==='failed') input.value='???';
    const contents=node('details',{},node('summary',{},label('contents')),list);
    contents.open=width===1440||Boolean(fragment);
    input.addEventListener('input',()=>{if(input.value.trim())contents.open=true;find();});
    let focusFrame=0;
    input.addEventListener('focus',()=>{
      cancelAnimationFrame(focusFrame);
      focusFrame=requestAnimationFrame(()=>{
        if(document.activeElement!==input)return;
        const box=input.getBoundingClientRect();
        const top=12, bottom=innerHeight-12;
        const delta=box.top<top?box.top-top:box.bottom>bottom?box.bottom-bottom:0;
        if(delta)window.scrollBy({top:delta,behavior:'instant'});
      });
    });
    function followHashStep() {
      if(!syncHashStep())return;
      const target=steps[ids.indexOf(active)];
      if(document.activeElement!==target)target.focus({preventScroll:true});
    }
    window.addEventListener('hashchange',followHashStep);
    app.dispose=()=>{
      window.removeEventListener('hashchange',followHashStep);
      cancelAnimationFrame(focusFrame);
    };
    find();
    const header=node('div',{},h(name(guide.os)+' · '+label(guide.title)),
      p(label('matchReview')+' '+label('sampleRelease')+' '+guide.code+' · '+name(guide.os)+' · '+guide.date));
    if(ids.includes(fragment)) requestAnimationFrame(()=> {
      const target=steps[ids.indexOf(active)];
      if(target?.isConnected && document.activeElement===document.body) focus(target);
    });
    return [node('div',{class:'fixture-layout reading'},node('div',{},node('label',{class:'field'},label('search'),input),result,reset,contents),
      node('article',{class:'steps'},header,...steps,link(t('download'),go('G05')+'#'+guide.os),link(t('openHelp'),go('G08'))))];
  }

  function help() {
    const idle=label(app.mode==='failed'?'failure':'options');
    const result=state(idle);
    const keys=app.mode==='minimum'?['missing']:['missing','refund','rights'];
    const entries=keys.map((k,i)=>{
      const details=note(label(k),label(k+'Body'));
      if(i===0)details.firstChild.dataset.test='primary';
      return details;
    });
    function reportOpenTopics() {
      const names=keys.filter((_key,i)=>entries[i].open).map(key=>label(key));
      result.textContent=names.length?label('openTopics')+': '+names.join(' · '):idle;
    }
    for(const entry of entries)entry.addEventListener('toggle',reportOpenTopics);
    const record=node('details',{'data-test':'redacted'},
      node('summary',{},label('reviewRecord')),
      node('div',{class:'record'},h(label('exampleRecord')),p(label('exampleWork')),p(label('exampleRedacted')),p(label('exampleNext'))));
    return [node('div',{class:'fixture-layout'},node('div',{},result,...entries,link(t('guides'),go('G07'))),
      node('div',{class:'fixture-sheet'},h(t('creator')),p(label('creatorBody')),record))];
  }

  function policies() {
    const key='vixie-review-example-v1';
    const forced=app.mode==='failed';
    let saved=false,denied=forced;
    if(!forced) {
      try {saved=sessionStorage.getItem(key)==='declined';} catch {denied=true;}
    }
    const result=state(label(saved?'declined':app.declined?'draftLocal':denied?'draftBlocked':'noChoice'));
    const decline=button(label('decline'),()=>{
      app.declined=true;
      if(!denied) {
        try {sessionStorage.setItem(key,'declined');saved=true;} catch {denied=true;}
      }
      result.textContent=label(saved?'declined':'draftLocal');
    },{'data-test':'primary'});
    const dateLabel=new Intl.DateTimeFormat(settings.locale==='vi'?'vi-VN':'en-US',{dateStyle:'long',timeZone:'UTC'});
    function draft(id,key,date,copy) {
      const published=node('time',{datetime:date},dateLabel.format(new Date(date+'T00:00:00Z')));
      return node('section',{id,tabindex:-1},h(t(key)),published,p(label('policy')),p(label(copy)));
    }
    const privacy=draft('fixture-privacy','privacy','2026-09-14','draftPrivacy');
    const terms=draft('fixture-terms','terms','2026-09-18','draftTerms');
    const nav=node('nav',{'aria-label':label('options')},link(t('privacy'),'#fixture-privacy'),link(t('terms'),'#fixture-terms'));
    return [nav,node('div',{class:'fixture-layout reading'},node('div',{class:'drafts'},privacy,terms),
      node('div',{class:'fixture-sheet'},app.mode==='long'?p(label('draftLong')):null,decline,result,link(t('download'),go('G05'))))];
  }

  const defaultFraming = () => ({zoom:'100',position:'center',draft:'',committed:''});

  function demo() {
    const saved = app.framing ??= defaultFraming();
    const result=state(app.mode==='failed'?label('model'):label('pausedScene'));
    const picture=shot(side(),'contact_before',t('beforeAlt'));
    const play=button(label('play'),()=>{result.textContent=label('model');},{'data-test':'primary'});
    const stop=button(label('stop'),()=>{result.textContent=label('stopped');play.focus();},{'data-test':'recover'});
    const zoom=node('input',{type:'range',min:100,max:150,step:10,value:saved.zoom,'data-test':'zoom'});
    const zoomResult=node('output');
    function paintCrop() {
      picture.style.scale=saved.zoom==='100'?'':String(Number(saved.zoom)/100);
      picture.style.transformOrigin=saved.position==='center'?'':saved.position+' center';
      zoomResult.textContent=saved.zoom+'%';
    }
    zoom.addEventListener('input',()=>{
      saved.zoom=zoom.value;
      paintCrop();
    });
    const framing=choices(label('framing'),[['center',label('center')],['left',label('left')],['right',label('right')]],saved.position,
      value=>{saved.position=value;paintCrop();},'framing');
    const position=framing.querySelector('select');
    const playback=node('div',{class:'demo-controls'},h(label('options')),result,
      node('div',{class:'fixture-actions'},play,stop,link(label('exit'),go('G08'))));
    const launch=node('div',{class:'launcher','aria-hidden':'true'},
      ...['mail','image','globe','calendar','camera'].map(icon=>node('img',{src:'/'+icon+'.svg',alt:''})));
    const stage=node('figure',{class:'fixture-stage'},node('figcaption',{},t('simulation')),
      node('div',{class:'still-surface','data-device':side()},picture,picture.tagName==='IMG'?launch:null));
    const caption=node('p',{id:'framing-note',hidden:''});
    const input=node('input',{type:'text',maxlength:32,'data-test':'caption',autocomplete:'off',spellcheck:'false'});
    input.value=saved.draft;
    input.addEventListener('input',()=>{saved.draft=input.value;});
    function paintNote() {
      caption.textContent=saved.committed;
      caption.hidden=!saved.committed;
    }
    input.addEventListener('keydown',event=>{
      if(event.isComposing||!['Escape','Enter'].includes(event.key))return;
      event.preventDefault();
      if(event.key==='Enter'){
        saved.draft=input.value;
        saved.committed=saved.draft.trim();
        paintNote();
      }else input.value=saved.draft=saved.committed;
      position.focus({preventScroll:true});
    });
    app.resetFraming=()=>{
      Object.assign(saved,defaultFraming());
      zoom.value=saved.zoom;
      position.value=saved.position;
      input.value=saved.draft;
      paintCrop();
      paintNote();
    };
    const reset=button(label('resetFraming'),app.resetFraming,{'data-test':'framing-reset'});
    paintCrop();
    paintNote();
    stage.append(caption);
    const editor=node('div',{class:'fixture-sheet demo-editor'},h(label('editor')),
      node('label',{class:'field'},label('zoom'),node('span',{class:'zoom-control'},zoom,zoomResult)),framing,
      node('label',{class:'field'},label('localCaption'),input),
      reset,
      p(app.mode==='long'?label('editorLong'):label('editorNote')),link(t('download'),go('G05')));
    return [node('div',{class:'fixture-layout demo'},playback,stage,editor)];
  }

  function navigation() {
    const codes=['1','2','3'];
    const version=()=>releaseExamples.find(item=>item.os===side());
    app.navStep??=1;
    const status=state();
    const steps=codes.map(code=>node('section',{id:'read-step-'+code,tabindex:-1},h(''),p(''),
      app.mode!=='minimum'?p(''):null));
    const toc=node('details',{class:'mobile-toc'},node('summary',{},label('contents')),
      ...codes.map((_key,i)=>{
        const jump=link('','#read-step-'+(i+1),{'data-toc':String(i+1)});
        jump.addEventListener('click',e=>{e.preventDefault();activate(i);});
        return jump;
      }));
    const article=node('article',{class:'steps reading-article'},toc,...steps,status);
    const dialog=node('dialog',{'aria-labelledby':'sheet-name'});
    const closer=button(t('close'),()=>dialog.close());
    const menu=button(label('sheet'),()=>dialog.showModal(),{'data-test':'primary'});
    function swapLanguage(fromDialog) {
      if(!fromDialog) rememberReading();
      settings.locale=settings.locale==='vi'?'en':'vi';
      env=environment(settings);
      app.reopen=fromDialog;
      app.restoreDirect=!fromDialog;
      if(parent!==self)parent.postMessage(settings.locale,location.origin);
      app.mount();
    }
    const alternate=settings.locale==='vi'?'English':'Tiếng Việt';
    const language=button(alternate,()=>swapLanguage(true),{'data-test':'language',lang:settings.locale==='vi'?'en':'vi'});
    const osLink=link(t('download'),go('G05')+'#'+side());
    const help=link(t('openHelp'),go('G08'));
    const heading=h(label('sheet'));
    heading.id='sheet-name';
    dialog.append(heading,language,choices(t('platform'),[['android','Android'],['windows','Windows']],side(),value=>{
      app.os=value;
      osLink.href=dockLink.href=rail.querySelector('[data-download]').href=footerDownload.href=go('G05')+'#'+value;
      paintArticle();
    },'navigation-os'),osLink,help,closer);
    dialog.addEventListener('close',()=>menu.focus({preventScroll:true}));
    const rail=node('nav',{'aria-label':label('related')},...codes.map((_key,i)=>{
      const step=link('','#read-step-'+(i+1),{'data-step':String(i+1)});
      step.addEventListener('click',e=>{e.preventDefault();activate(i);});
      return step;
    }), link(t('download'),go('G05')+'#'+side(),{'data-download':''}),link(t('help'),go('G08')));
    const dockLink=link(t('download'),go('G05')+'#'+side());
    const directLanguage=button(alternate,()=>swapLanguage(false),{'data-test':'direct-language',lang:settings.locale==='vi'?'en':'vi'});
    const dock=node('div',{class:'fixture-dock'},dockLink,directLanguage,menu);
    const dockSlot=node('div',{class:'fixture-dock-slot'},dock);
    let restingHeight=48;
    let trackedY=window.scrollY;
    let restoring=Boolean(app.reopen||app.restoreDirect);
    const onScroll=()=>{
      const mobile=matchMedia('(max-width:760px)').matches;
      dockSlot.toggleAttribute('data-docked',mobile&&dockSlot.getBoundingClientRect().top+restingHeight<=0);
    };
    // Compare readable text lines, not section padding. A fixed action bar is
    // not part of the reading viewport. Programmatic TOC and locale restores
    // record their final y before the queued scroll event can change the step.
    function rememberReading() {
      if(restoring||dialog.open||trackedY===window.scrollY)return;
      trackedY=window.scrollY;
      const bottom=dockSlot.hasAttribute('data-docked')
        ? Math.min(window.innerHeight,dock.getBoundingClientRect().top)
        : window.innerHeight;
      const range=document.createRange();
      const last=steps.findLastIndex(step=>Array.from(step.children).some(line=>{
        range.selectNodeContents(line);
        return Array.from(range.getClientRects()).some(r=>r.width>0&&r.height>0&&r.top>=0&&r.bottom<=bottom);
      }));
      if(last!==-1)moved(last);
    }
    function trackScroll() { onScroll(); rememberReading(); }
    function activate(i) {
      const step=steps[i];
      step.focus({preventScroll:true});
      step.scrollIntoView({block:'start',behavior:'instant'});
      trackedY=window.scrollY;
      onScroll();
      moved(i);
    }
    const measure=new ResizeObserver(()=>{
      if(!dockSlot.hasAttribute('data-docked'))restingHeight=dock.offsetHeight;
      dockSlot.style.setProperty('--fixture-bar-height',restingHeight+'px');
      const fixture=dockSlot.closest('.fixture');
      if(fixture)fixture.style.setProperty('--fixture-bar-height',dock.offsetHeight+'px');
      onScroll();
    });
    measure.observe(dock);
    window.addEventListener('scroll',trackScroll,{passive:true});
    window.addEventListener('resize',onScroll,{passive:true});
    app.dispose=()=>{
      measure.disconnect();
      window.removeEventListener('scroll',trackScroll);
      window.removeEventListener('resize',onScroll);
    };
    const logo=link('','/?cell=A-wide&width='+width,{'aria-label':t('home')});
    logo.append(node('img',{src:'/wordmark.svg',alt:'',width:144,height:46}));
    const mast=node('nav',{class:'fixture-mast','aria-label':t('main')},logo,
      node('div',{},link(t('guides'),go('G07')),link(t('help'),go('G08'))));
    const footerDownload=link(t('download'),go('G05')+'#'+side(),{'data-footer-download':''});
    const footer=node('footer',{class:'fixture-footer'},node('div',{},h(t('product')),footerDownload,link(t('guides'),go('G07'))),
      node('div',{},h(t('assistance')),link(t('help'),go('G08')),link(t('creator'),go('G08'))),
      node('div',{},h(t('policy')),link(t('privacy'),go('G09')+'#fixture-privacy')));
    function stepTitle(i) {
      return label(app.mode==='long'&&i===1?(side()==='android'?'longDetail':'longWindows'):version().headers[i]);
    }
    function paintArticle() {
      const active=version();
      article.dataset.os=active.os;
      for (const [i,step] of steps.entries()) {
        step.firstChild.textContent=stepTitle(i);
        step.children[1].textContent=label(active.steps[i]);
        if(step.children[2])step.children[2].textContent=label(active.extra[i]);
        rail.querySelector('[data-step="'+(i+1)+'"]').textContent=stepTitle(i);
        toc.querySelector('[data-toc="'+(i+1)+'"]').textContent=stepTitle(i);
      }
      moved(app.navStep-1);
    }
    function moved(i) {
      app.navStep=i+1;
      article.dataset.activeStep=String(app.navStep);
      status.textContent=label('current')+': '+stepTitle(i)+' · '+name(side());
    }
    steps.forEach((el,i)=>el.addEventListener('focus',()=>moved(i)));
    paintArticle();
    if(app.mode==='failed')status.textContent=label('failure');
    if(app.reopen) {
      app.reopen=false;
      requestAnimationFrame(()=>{
        activate(app.navStep-1);
        dialog.showModal();
        language.focus({preventScroll:true});
        trackedY=window.scrollY;
        restoring=false;
      });
    }
    if(app.restoreDirect) {
      app.restoreDirect=false;
      requestAnimationFrame(()=>{
        activate(app.navStep-1);
        directLanguage.focus({preventScroll:true});
        trackedY=window.scrollY;
        restoring=false;
      });
    }
    return [mast,dockSlot,node('div',{class:'fixture-layout reading'},rail,article),dialog,footer];
  }

  function features() {
    const result=state();
    const primary=choices(t('platform'),[['android','Android'],['windows','Windows']],side(),os=>{app.os=os;paint();},'primary');
    const stage=node('div',{class:'fixture-compare'});
    const guide=link(t('setupLink'),go('G07'));
    const facts=node('dl',{class:'feature-differences'},
      node('dt',{},'Android'),node('dd',{},t('androidHint','android')),
      node('dt',{},'Windows'),node('dd',{},t('windowsHint','windows')));
    function paint() {
      const os=side();
      result.textContent=t('simulation',os);
      guide.href=go('G07')+'#'+os;
      const card=item=>{
        const cue=node('div',{class:'launcher','aria-hidden':'true'},
          ...['mail','image','globe','calendar','camera'].map(icon=>node('img',{src:'/'+icon+'.svg',alt:''})));
        const img=shot(item,'contact_after',t(item+'Eyes',item));
        const still=node('div',{class:'still-surface','data-device':item},img,
          img.tagName==='IMG'?cue:null,img.tagName==='IMG'&&item==='windows'?node('img',{src:'/pointer.svg',class:'pointer',alt:''}):null);
        return node('article',{class:'fixture-study','data-active':String(item===os)},h(name(item)),
          app.mode==='failed'?p(t(item+'Eyes',item)):still,
          app.mode==='long'?p(t(item+'Check',item)):null);
      };
      stage.replaceChildren(...(width===390||app.mode==='minimum'?[os]:['android','windows']).map(card));
      if(app.mode==='failed') result.textContent+=' '+t('imageError');
    }
    paint();
    return [primary,result,stage,facts,guide];
  }
  const tasks={G01:navigation,G03:recovery,G04:features,G05:download,G06:explore,G07:docs,G08:help,G09:policies,G10:demo};
  app.mount=()=>{
    app.dispose?.();
    app.dispose=null;
    const root=document.documentElement;
    root.lang=settings.locale;
    root.dataset.group=group;
    root.dataset.theme=kind==='proposal'?settings.theme:'light';
    root.dataset.motion=matchMedia('(prefers-reduced-motion:reduce)').matches?'still':settings.motion;
    root.className='cell';
    const head=node('header',{class:'fixture-header'},p(label(kind==='sketch'?'refs':'notice')),node('h1',{},title()));
    const wrapper=node('main',{class:'fixture','data-kind':kind,'data-state':app.mode});
    if (kind==='sketch') {
      wrapper.append(head,node('img',{class:'fixture-reference',src:'/' + settings.locale+'-'+old.route+'-'+width+'.png',
        alt:title()+' · 8894129 · '+width+' px',width}));
    } else if(kind==='history') {
      wrapper.append(head,h(label('history')),node('p',{lang:'en'},old.gap),p(label('closest')+': aec4c95 · '+old.old),
        link(label('refs'),go(group,'sketch')));
    } else {
      const options=fixtureModes.map(value=>[value,label(value)]);
      wrapper.append(head,choices(label('fixture'),options,app.mode,value=>{
        app.mode=value;app.mount();document.querySelector('[data-test=fixture]').focus();
      },'fixture'),...tasks[group]());
    }
    document.body.replaceChildren(wrapper);
  };
  const environment=value=>[value.locale,value.theme,value.motion,value.os].join(',');
  let env=environment(settings);
  app.receive=next=>{
    const state=environment(next);
    if (env===state) return;
    if (settings.os!==next.os) app.os=null;
    Object.assign(settings,next);
    env=state;
    app.mount();
  };
  if (group==='G10'&&kind==='proposal') window.addEventListener('pagehide',()=>app.resetFraming?.());
  app.mount();
  return app;
}
