// Private reference only. Paths below are relative to the Flutter package, not HTTP routes.
export const buildRef = '3f7e9937d42a401be761946212af8fc13bc0da5b';
export const sources = Object.freeze({
  library: 'lib/features/library/view/library_screen.dart#_LibraryData',
  select: 'lib/features/library/view/library_screen.dart#_openItem',
  grid: 'lib/features/library/view/widgets/library_item_grid.dart#LibraryItemGrid',
  card: 'lib/features/library/view/widgets/vx_library_item_card.dart#VxLibraryItemCard',
  detail: 'lib/features/library/view/wallpaper_detail_screen.dart#_DetailPreview',
  action: 'lib/features/library/view/wallpaper_detail_screen.dart#_DetailActions',
  apply: 'lib/features/apply/view/apply_export_screen.dart#ApplyExportScreen',
  character: 'lib/app/routing/route_helpers.dart#openCompanion',
  companion: 'lib/features/character/view/vx_companion_flow.dart#VxCompanionFlow',
});

// Only the visual keys are from the source. Names, account state and tags are fixtures.
// No packageId override. The inactive signal-night key maps to the same swatch in Detail.
export const wallpaper = Object.freeze({
  id: 'signal-night', type: 'wallpaper', title: 'Sea Glass', initial: 'S',
  size: '26 MB', ink: '#00aeef', fill: '#55162f', accent: '#ed008c',
});
export const character = Object.freeze({
  id: 'sample-c', type: 'character', title: 'Clover', initial: 'C',
  size: '-', ink: '#101010', fill: '#00aeef', accent: '#ed008c',
});
export const collection = Object.freeze([wallpaper, character, Object.freeze({
  id: 'quiet-grid', type: 'wallpaper', title: 'Quartz', initial: 'Q',
  size: '18 MB', ink: '#fff000', fill: '#4b2e83', accent: '#00aeef',
})]);

// App labels remain the English literals in the checked build. These are editorial resources.
export const copy = {
  en: {
    notice: 'Android · Simulated example', restart: 'Restart', app: 'Simulated VixieAI app',
    returnToStoryboard: 'Back to storyboard',
    referenceOnly: 'Reference only',
    limit: 'Sample items and values only. Nothing changes on your device.',
    library: 'Select Sea Glass in Library.',
    libraryText: 'Tap the wallpaper, not the heart. Clover opens a separate Companion example.',
    libraryCharacter: 'Select Clover in Library.',
    libraryCharacterText: 'Tap the character, not the heart. This opens Companion separately.',
    detail: 'Check the Sea Glass preview.',
    detailText: '“Apply wallpaper” opens settings. The wallpaper is not active.',
    apply: 'Stop before applying.',
    applyText: 'The example stops at APPLY WALLPAPER, before APPLY NOW. It does not show the Android picker or home screen result.',
    companion: 'Companion opens separately.',
    companionText: 'Library opens Companion without passing a character ID. This example has no active companion.',
    gap: 'At this width (721–899 px), “Apply wallpaper” is unavailable. Resize the example or return to Library.',
    favorite: 'The heart is a separate favorite control. Tap Sea Glass to open its preview.',
    current: 'Quartz is the existing example wallpaper. Choose Sea Glass to preview a different one.',
    close: 'Return to Library',
  },
  vi: {
    notice: 'Android · Ví dụ mô phỏng', restart: 'Xem lại', app: 'Mô phỏng ứng dụng VixieAI',
    returnToStoryboard: 'Quay lại bảng phân cảnh',
    referenceOnly: 'Chỉ để minh họa',
    limit: 'Vật phẩm và số liệu chỉ để minh họa. Thiết bị của bạn không thay đổi.',
    library: 'Chọn Sea Glass trong Library.',
    libraryText: 'Chạm vào hình nền, không chạm vào trái tim. Clover mở ví dụ riêng về Companion.',
    libraryCharacter: 'Chọn Clover trong Library.',
    libraryCharacterText: 'Chạm vào nhân vật, không chạm vào trái tim. Companion sẽ mở riêng.',
    detail: 'Xem trước hình nền Sea Glass.',
    detailText: '“Apply wallpaper” mở phần cài đặt. Hình nền vẫn chưa được áp dụng.',
    apply: 'Dừng trước khi áp dụng.',
    applyText: 'Ví dụ dừng ở APPLY WALLPAPER, trước khi chọn APPLY NOW. Không hiển thị bước chọn hình nền của Android hay kết quả trên màn hình chính.',
    companion: 'Companion mở riêng.',
    companionText: 'Library mở Companion mà không gửi mã nhân vật. Trong ví dụ này, chưa có nhân vật nào hoạt động.',
    gap: 'Ở độ rộng này (721–899 px), nút “Apply wallpaper” không hiển thị. Hãy đổi kích thước cửa sổ hoặc quay lại Library.',
    favorite: 'Trái tim là nút yêu thích riêng. Chạm vào Sea Glass để xem trước.',
    current: 'Quartz là hình nền hiện tại trong ví dụ. Chọn Sea Glass để xem trước hình nền khác.',
    close: 'Quay lại Library',
  },
};

/**
 * @typedef {'library'|'detail'|'apply'|'companion'} Screen
 * @typedef {'en'|'vi'} Locale
 * @typedef {{id: Screen, predecessor: Screen|null, locale: Locale, platform: 'android',
 * buildRef: string, sourceWidget: string, claim: string, evidenceLevel: 'source'|'mock',
 * visualRights: 'synthetic-only', startFrame: number, endFrame: number, targetId: string|null,
 * actionFrame: number|null, cueKey: string, transcriptKey: string,
 * nextState: Screen|null, fallback: string, itemId: string|null}} Cue
 */

// This tracer has no on-device tail. 75 is the Library in-point; the separate
// Companion comparison is never concatenated with the wallpaper route.
const tracks = {
  wallpaper: [
    ['library', 75, 210, 'select-wallpaper', 203, 'Choose an inactive wallpaper.'],
    ['detail', 210, 414, 'open-apply', 407, 'Preview the same item and open settings.'],
    ['apply', 414, 465, null, null, 'Stop at ApplyExportScreen.'],
  ],
  character: [
    ['library', 0, 135, 'select-character', 128, 'Open Companion without an item ID.'],
    ['companion', 135, 270, null, null, 'No active companion in this fixture.'],
  ],
};

export const cueKey = (branch, id) => branch === 'character' && id === 'library' ? 'libraryCharacter' : id;

/** @param {'wallpaper'|'character'} branch @param {Locale} locale @returns {Cue[]} */
export function shots(branch, locale) {
  if (!Object.hasOwn(tracks, branch) || !Object.hasOwn(copy, locale)) throw Error('Unknown variant');
  const spec = tracks[branch];
  return spec.map(([id, startFrame, endFrame, targetId, actionFrame, claim], i) => ({
    id, predecessor: spec[i - 1]?.[0] ?? null, locale, platform: 'android', buildRef,
    sourceWidget: sources[id], claim, evidenceLevel: 'source', visualRights: 'synthetic-only',
    startFrame, endFrame, targetId, actionFrame, cueKey: cueKey(branch, id), transcriptKey: cueKey(branch, id) + 'Text',
    nextState: spec[i + 1]?.[0] ?? null, fallback: 'library',
    itemId: branch === 'character' ? (i ? null : character.id) : wallpaper.id,
  }));
}

/** @param {Cue[]} sheet @param {'wallpaper'|'character'} branch */
export function validate(sheet, branch) {
  const expected = shots(branch, sheet[0]?.locale);
  if (sheet.length !== expected.length) throw Error('Unsupported route length');
  for (const [index, cue] of sheet.entries()) {
    if (!cue || Object.keys(cue).length !== Object.keys(expected[index]).length) {
      throw Error('Invalid shot schema');
    }
    for (const [key, value] of Object.entries(expected[index])) {
      if (!Object.hasOwn(cue, key) || cue[key] !== value) throw Error('Invalid ' + key + ' in ' + branch + ' shot ' + index);
    }
    if (index && sheet[index - 1].endFrame !== cue.startFrame) throw Error('Discontinuous cut');
    if (cue.targetId && !(cue.actionFrame >= cue.startFrame && cue.actionFrame < cue.endFrame)) {
      throw Error('Action outside shot');
    }
    for (const key of [cue.cueKey, cue.transcriptKey]) {
      if (!copy[cue.locale][key]?.trim()) throw Error('Missing translation: ' + key);
    }
  }
  return sheet;
}

/** Fail closed on mismatched route, target or item, including manufactured Companion handoffs. */
export function advance(state, target, item) {
  if (state === 'library' && item === character && target === 'select-character') return 'companion';
  if (state === 'library' && item === wallpaper && target === 'select-wallpaper') return 'detail';
  if (state === 'detail' && item === wallpaper && target === 'open-apply') return 'apply';
  throw Error('Unverified transition');
}

// Independent source-only pilot. The Character comparison remains a separate still study.
export const fps = 30;
export const endFrame = 465;
export const pilotCopy = Object.freeze({
  en: {
    name: 'Wallpaper setup', simulation: 'SIMULATED EXAMPLE',
    credit: 'App route crop · No device changes',
    boundary: 'No wallpaper change is shown.',
    cropNote: 'The preview shows the app route only. Desktop sidebar and mobile bottom navigation are outside the crop.',
    target: ['Preview the intended wallpaper.', 'Sea Glass is a synthetic target sample, not an installed wallpaper.'],
    library: ['Select Sea Glass in Library.', 'Choose the wallpaper tile, not its heart.'],
    preview: ['Check the Sea Glass preview.', 'Detail shows the selected wallpaper, still inactive.'],
    action: ['Select “Apply wallpaper”.', 'This only opens wallpaper settings.'],
    android: ['Stop before applying.', 'The example stops at APPLY WALLPAPER, before anyone selects APPLY NOW. It shows neither the Android picker nor the home screen result.'],
    windows: ['Stop before enabling.', 'The example stops at APPLY WALLPAPER. Neither ENABLE WALLPAPER nor APPLY NOW is selected. No desktop result is shown.'],
    play:'Play', pause:'Pause', replay:'Replay', restart:'Restart', next:'Next scene', frame:'Frame', scenes:'Scenes',
    transcript:'Storyboard & transcript', tracer:'Try Library (Android)', companion:'Separate Companion example (Android)',
    motionUnavailable:'The preview did not load. Read the storyboard below or reload the preview.', retry:'Reload preview',
    static:'Reduced motion: seek or choose a scene.',
    inert:'Simulated preview.',
    position:'Playback position', positionSeconds:'seconds', positionOf:'of', positionLastFrame:'last frame',
    previewRegion:'Selected scene preview', returnToControls:'Back to playback controls',
    inspect:'Zoom in to read', exitInspect:'Back to overview', inspectHint:'Swipe inside the preview or use the arrow keys to move around. Press Escape to return to the overview.',
    source:'Source', variant:'Choose platform and language',
  },
  vi: {
    name: 'Thiết lập hình nền', simulation: 'VÍ DỤ MÔ PHỎNG',
    credit: 'Khung nội dung ứng dụng · Không thay đổi thiết bị',
    boundary: 'Ví dụ không hiển thị kết quả.',
    cropNote: 'Khung hình chỉ hiển thị nội dung ứng dụng, không gồm thanh bên của máy tính hoặc thanh điều hướng ở cuối màn hình điện thoại.',
    target: ['Xem hình nền mẫu.', 'Sea Glass là hình nền minh họa, chưa được cài đặt.'],
    library: ['Chọn Sea Glass trong Library.', 'Chọn ô hình nền, không chọn trái tim.'],
    preview: ['Kiểm tra bản xem trước Sea Glass.', 'Trong Detail, Sea Glass chưa được áp dụng.'],
    action: ['Chọn “Apply wallpaper”.', 'Nút này chỉ mở phần cài đặt hình nền.'],
    android: ['Dừng trước khi áp dụng.', 'Ví dụ dừng ở APPLY WALLPAPER, trước khi chọn APPLY NOW. Không hiển thị bước chọn hình nền của Android hay kết quả trên màn hình chính.'],
    windows: ['Dừng trước khi bật hình nền.', 'Ví dụ dừng ở APPLY WALLPAPER. Chưa chọn ENABLE WALLPAPER hay APPLY NOW. Không hiển thị kết quả trên màn hình máy tính.'],
    play:'Phát', pause:'Tạm dừng', replay:'Phát lại', restart:'Về đầu', next:'Cảnh tiếp theo', frame:'Khung hình', scenes:'Các cảnh',
    transcript:'Bảng phân cảnh và mô tả', tracer:'Thử dùng Library (Android)', companion:'Xem ví dụ riêng về Companion (Android)',
    motionUnavailable:'Không mở được bản xem trước. Đọc bảng phân cảnh bên dưới hoặc tải lại bản xem trước.', retry:'Tải lại bản xem trước',
    static:'Giảm chuyển động: tua hoặc chọn cảnh.',
    inert:'Ví dụ mô phỏng.',
    position:'Vị trí phát', positionSeconds:'giây', positionOf:'trên', positionLastFrame:'khung cuối',
    previewRegion:'Xem trước cảnh đã chọn', returnToControls:'Quay lại bộ điều khiển',
    inspect:'Phóng to để đọc', exitInspect:'Về toàn cảnh', inspectHint:'Vuốt ngang hoặc dọc trong khung xem, hoặc dùng phím mũi tên. Nhấn Escape để về toàn cảnh.',
    source:'Mã nguồn', variant:'Chọn nền tảng và ngôn ngữ',
  },
});

/**
 * @typedef {'android'|'windows'} Platform
 * @typedef {'target'|'library'|'preview'|'action'|'apply'} PilotID
 * @typedef {Omit<Cue, 'id'|'predecessor'|'nextState'|'platform'> &
 * {id:PilotID, predecessor:PilotID|null, nextState:PilotID|null, platform:Platform}} PilotCue
 */

const pilotOrder = /** @type {const} */ (['target','library','preview','action','apply']);
const boundaries = [0,75,210,345,414,endFrame];

/** @param {Platform} platform @param {Locale} locale @returns {PilotCue[]} */
export function pilotShots(platform, locale) {
  if (!['android','windows'].includes(platform) || !Object.hasOwn(pilotCopy, locale)) throw Error('Unknown pilot variant');
  const spec = {
    target: [sources.card, 'target', null, null, 'mock'],
    library: [sources.library, 'library', 'select-wallpaper', 203, 'source'],
    preview: [sources.detail,'preview',null,null,'source'],
    action: [sources.action,'action','open-apply',407,'source'],
    apply: [sources.apply,platform,null,null,'source'],
  };
  return pilotOrder.map((id, index) => {
    const [sourceWidget, cueKey, targetId, actionFrame, evidenceLevel] = spec[id];
    return {
      id, predecessor: pilotOrder[index - 1] ?? null, nextState: pilotOrder[index + 1] ?? null,
      platform, locale, buildRef, sourceWidget, cueKey, transcriptKey: cueKey,
      evidenceLevel, visualRights:'synthetic-only', startFrame:boundaries[index], endFrame:boundaries[index+1],
      targetId, actionFrame, claim:pilotCopy[locale][cueKey][1], fallback:'storyboard', itemId:wallpaper.id,
    };
  });
}

/** @param {PilotCue[]} sheet */
export function validatePilot(sheet) {
  const expected = pilotShots(sheet[0]?.platform, sheet[0]?.locale);
  if (expected.length !== sheet.length) throw Error('Unsupported pilot route length');
  for (const [i, shot] of sheet.entries()) {
    const keys = Object.keys(expected[i]);
    if (!shot || Object.keys(shot).length !== keys.length) throw Error('Invalid pilot cue schema');
    for (const key of keys) {
      if (!Object.hasOwn(shot,key) || shot[key] !== expected[i][key]) throw Error('Invalid pilot ' + key);
    }
    const lines = pilotCopy[shot.locale][shot.cueKey];
    if (lines.length !== 2 || lines.some(line => !line.trim())) throw Error('Missing pilot translation');
    if (shot.targetId !== null && !(shot.actionFrame >= shot.startFrame && shot.actionFrame < shot.endFrame)) throw Error('Invalid action cue');
  }
  return sheet;
}
