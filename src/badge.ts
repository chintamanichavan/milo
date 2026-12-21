/** The app icon: an M whose outer stems curl like a bull's horns. */
export function miloMark(size = 20, _stroke = 34): string {
  // the llama from the app icon, so the header matches the home screen
  return `<img class="mark" src="/icon-v7.svg" width="${size}" height="${size}" alt="" aria-hidden="true"
    style="border-radius:${Math.round(size * 0.22)}px;vertical-align:middle">`;
}
