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
    limit: 'Sample items and values only. Nothing changes on your device.',
    library: 'Select Sea Glass in Library.',
    libraryText: 'Tap the wallpaper, not the heart. Clover opens a separate Companion example.',
    libraryCharacter: 'Select Clover in Library.',
    libraryCharacterText: 'Tap the character, not the heart. This opens Companion separately.',
    detail: 'Check the Sea Glass preview.',
    detailText: '“Apply wallpaper” opens settings. The wallpaper is not active.',
    apply: 'Stop before applying.',
    applyText: 'This is the Apply screen. Device confirmation and the final result are not shown.',
    companion: 'Companion opens separately.',
    companionText: 'The app does not pass the selected character to this screen. This example has no active companion.',
    gap: 'The source shows no Apply control at 721–899 px. Resize the example or return to Library.',
    favorite: 'The heart is a separate favorite control. Tap Sea Glass to open its preview.',
    current: 'Quartz is the existing example wallpaper. Choose Sea Glass to preview a different one.',
    close: 'Return to Library',
  },
  vi: {
    notice: 'Android · Ví dụ mô phỏng', restart: 'Xem lại', app: 'Mô phỏng ứng dụng VixieAI',
    limit: 'Vật phẩm và số liệu chỉ để minh họa. Thiết bị của bạn không thay đổi.',
    library: 'Chọn Sea Glass trong Library.',
    libraryText: 'Chạm vào hình nền, không chạm vào trái tim. Clover mở ví dụ riêng về Companion.',
    libraryCharacter: 'Chọn Clover trong Library.',
    libraryCharacterText: 'Chạm vào nhân vật, không chạm vào trái tim. Companion sẽ mở riêng.',
    detail: 'Xem trước hình nền Sea Glass.',
    detailText: '“Apply wallpaper” mở phần cài đặt. Hình nền vẫn chưa được áp dụng.',
    apply: 'Dừng trước khi áp dụng.',
    applyText: 'Đây là màn hình Apply. Ví dụ không mô phỏng bước xác nhận trên thiết bị hay kết quả cuối cùng.',
    companion: 'Companion mở riêng.',
    companionText: 'Ứng dụng không chuyển nhân vật đã chọn sang màn hình này. Ví dụ này chưa có nhân vật nào hoạt động.',
    gap: 'Mã nguồn không hiển thị nút Apply ở độ rộng 721–899 px. Hãy đổi kích thước hoặc quay lại Library.',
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
