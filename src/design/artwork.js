// Original vector artwork. Only these fixed drawings are inserted as SVG.
// The site variables let the same picture follow color edits and dark mode.
const ink = "var(--site-text)"
const paper = "var(--site-background)"
const tint = "var(--site-surface)"
const accent = "var(--site-accent)"
const onAccent = "var(--site-accent-foreground)"

const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join("")
const svg = (size, shapes) => `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 ${size}" fill="${accent}">${shapes}</svg>`
const icon = shapes => svg("40 40", shapes)
const picture = shapes => svg("560 360", `<path fill="${tint}" d="M0 0h560v360H0z"/>${shapes}`)

export const MARKS = {
  bloom: icon(repeat(8, i => `<ellipse cx="20" cy="10" rx="4.5" ry="9.5" transform="rotate(${45 * i} 20 20)"/>`)),
  peak: icon(`<path d="M0 34 16 5l7 13-3 5-4-7L9 29h6L28 8l12 26H26l3-5h3l-5-10-9 15Z"/>`),
  orbit: icon(`<circle cx="20" cy="20" r="10"/><ellipse cx="20" cy="20" rx="21" ry="8" fill="none" stroke="${accent}" stroke-width="3" transform="rotate(-40 20 20)"/>`),
  tiles: icon(`<path d="M2 2h16v16A16 16 0 0 1 2 2m20 0h16v16H22zM2 22h16v16H2zm20 0a16 16 0 0 1 16 16H22z"/>`),
}

const coffee = picture(`
  <path d="M0 0h248L81 360H0Z" opacity=".14"/>
  <path d="M479 0h81v360H313Z" opacity=".27"/>
  <path fill="${ink}" opacity=".12" d="M218 60 432 168l128 84v108H303L148 258Z"/>
  <circle cx="274" cy="180" r="138" fill="${paper}"/>
  <circle cx="274" cy="180" r="124" fill="none" stroke="${accent}" stroke-width="2"/>
  <g transform="rotate(32 274 180)">
    <ellipse cx="296" cy="193" rx="99" ry="96" fill="${ink}" opacity=".14"/>
    <rect x="343" y="161" width="62" height="38" rx="17"/>
    <circle cx="274" cy="180" r="98"/>
    <circle cx="274" cy="180" r="88" fill="${paper}"/>
    <circle cx="274" cy="180" r="82" fill="${ink}"/>
    <circle cx="274" cy="180" r="76" fill="${accent}"/>
    <g fill="${onAccent}">
      <path d="M274 233q-3-24-33-30t-25-43q8 20 32 23t26 30q2-27 26-30t32-23q5 37-25 43t-33 30Z"/>
      <path d="M274 192q-2-20-24-24t-21-29q6 13 24 15t21 21q3-19 21-21t24-15q1 25-21 29t-24 24Z"/>
      <path d="M274 155q-37-28-18-35 11-4 18 8 7-12 18-8 19 7-18 35Z"/>
    </g>
  </g>
  <g transform="rotate(23 107 174)" fill="${ink}">
    <ellipse cx="107" cy="97" rx="16" ry="25"/>
    <path d="M104 113h6l3 145a6 6 0 0 1-12 0Z"/>
    <path stroke="${tint}" stroke-width="2" fill="none" d="M98 98q0-14 10-18"/>
  </g>
  <g fill="${ink}" transform="translate(466 77) rotate(-26)">
    <ellipse rx="12" ry="18"/><ellipse cx="26" cy="38" rx="17" ry="11"/>
    <path d="M1-16Q-6-6 0 1t-1 15m12 21q8 6 15 1t15 0" stroke="${tint}" fill="none" stroke-width="2"/>
  </g>`)

const house = picture(`
  <circle cx="414" cy="102" r="66" fill="${paper}"/>
  <path opacity=".28" d="M0 113 99 62l174 114 96-16 191-63v178H0Z"/>
  <path d="M0 228h560v132H0Z"/>
  <path fill="${ink}" d="M78 253h388v18H78zm58-122h281v126H136z"/>
  <path fill="${paper}" d="M157 99h233v89H157zM94 181h364v84H94z"/>
  <path fill="${ink}" d="M134 86h266v13H134zm-52 87h401v12H82zm30 20h162v61H112zm72-83h164v52H184zm179 84h79v68h-79z"/>
  <path d="M184 110h164v52H184zm-72 83h162v61H112z"/>
  <path fill="${paper}" opacity=".25" d="M226 110h67l-43 52h-66Zm-50 83h72l-55 61h-72Z"/>
  <path d="M237 109v53m58-53v53m-130 31v61m56-61v61" stroke="${ink}" stroke-width="5"/>
  ${repeat(7, i => `<path stroke="${accent}" stroke-width="5" d="M${298 + i * 8} 193v69"/>`)}
  <path fill="${tint}" d="M363 271h79l113 89H309Z"/>
  <path fill="${ink}" opacity=".4" d="M0 284h345L73 360H0Z"/>
  <path fill="${ink}" d="M67 76q-42 89-32 139 10 28 29 22v56h7v-56q28 0 27-34T67 76m423 22q-27 77-23 107 4 27 20 26v42h7v-42q23-8 21-29Z"/>
  <path stroke="${paper}" d="M67 142v84l16-35m407-34v70" fill="none" stroke-width="2"/>`)

const lake = picture(`
  <circle cx="361" cy="113" r="74" fill="${paper}"/>
  <path opacity=".32" d="M0 125 87 78l88 81L303 43l108 122 80-77 69 46v97H0Z"/>
  <path fill="${paper}" d="m227 112 76-69 57 64-40-19-21 24-15-26-17 20-8-6Z"/>
  <path d="M0 117 54 88l125 84 46-17 128 43 143-70 64 37v77H0Z"/>
  <path fill="${ink}" d="M0 141q62 14 120 48t172 36H0zm560 6q-123 66-245 78h245Z"/>
  <path fill="${paper}" d="M0 226h560v134H0Z"/>
  <path opacity=".38" d="M0 226h560v18l-130 36-65-8-63 37-99-56-62 23L0 241Z"/>
  <path d="M0 236h230L0 259Zm560 2-132 8 132 9Zm-410 65 145-4 95 4Zm53 18 220-5-80 8Z"/>
  <g fill="${ink}">
    <path d="M0 253q53 26 82 52t143 55H0Zm560 28q-75 45-194 79h194Z"/>
    ${[[-5, 302, 1.8], [62, 310, 1.3], [105, 337, .93], [516, 326, 1.05], [553, 315, 1.6]].map(([x, y, s]) =>
      `<path transform="translate(${x} ${y}) scale(${s})" d="M-3 0v-20h-33l18-27h-12l17-28h-9L0-134l22 59h-9l17 28H18l18 27H3V0Z"/>`).join("")}
    <path d="M287 267h68l-12 9h-45Z"/>
  </g>
  <path d="M314 263v-42l-21 42zm5 0v-30l22 30z"/>`)

const bag = picture(`
  <path d="M0 0h170L0 240Zm560 0H375L144 360h416Z" opacity=".16"/>
  <circle fill="${paper}" cx="286" cy="180" r="145"/>
  <ellipse fill="${ink}" cx="311" cy="313" rx="172" ry="13" opacity=".32"/>
  <path fill="none" stroke="${ink}" stroke-width="13" d="M247 175V97a53 53 0 0 1 106 0v78"/>
  <path fill="${ink}" d="m186 131 198 7 33 171-61 6Z"/>
  <path d="M166 126h200l20 185H146Z"/>
  <path fill="${ink}" opacity=".24" d="m166 126 44 185h-64Zm200 0-46 185h66Z"/>
  <g fill="none" stroke="${onAccent}">
    <path d="M174 135h184l18 168H156Z" stroke-dasharray="3 3" stroke-width="1.5"/>
    <path d="M214 162v-59a52 52 0 0 1 104 0v59" stroke="${accent}" stroke-width="12"/>
    <path d="M214 162v-59a52 52 0 0 1 104 0v59" opacity=".75" stroke-dasharray="3 3"/>
    <path d="m266 183 15 15-15 15-15-15Z"/>
  </g>
  <g fill="${onAccent}"><circle cx="214" cy="154" r="4"/><circle cx="318" cy="154" r="4"/><circle cx="266" cy="198" r="4"/></g>`)

const phone = picture(`
  <path d="M0 305C99 160 253 212 333 92S510 39 560 0v360H0Z" opacity=".24"/>
  <path d="M0 323C111 253 250 339 406 216Q479 168 560 137v223H0Z"/>
  <g transform="rotate(9 280 180)">
    <rect x="204" y="30" width="172" height="318" rx="31" fill="${ink}" opacity=".25"/>
    <rect x="195" y="20" width="170" height="318" rx="31" fill="${ink}"/>
    <rect x="202" y="27" width="156" height="304" rx="25" fill="${paper}"/>
    <rect x="255" y="33" width="50" height="10" rx="5" fill="${ink}"/>
    <g stroke-width="12" fill="none">
      <circle cx="280" cy="120" r="48" stroke="${tint}"/>
      <circle cx="280" cy="120" r="48" stroke="${accent}" stroke-linecap="round" stroke-dasharray="227 320" transform="rotate(-90 280 120)"/>
    </g>
    <path d="m265 121 10 10 21-23" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M221 196h54m-54 13h78" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>
    ${[26, 43, 34, 55, 23, 48, 63].map((height, i) => `<rect x="${221 + 18 * i}" y="${294 - height}" width="11" height="${height}" rx="4"/>`).join("")}
    <rect x="256" y="318" width="48" height="4" rx="2" fill="${ink}"/>
  </g>`)

const space = picture(`
  <path fill="${ink}" d="M0 0h560v360H0Z"/>
  <g fill="${paper}">
    ${repeat(46, i => `<circle cx="${i * 127 % 560}" cy="${i * i * 31 % 349}" r="${i % 3 + 0.6}" opacity="${0.4 + i % 4 * 0.15}"/>`)}
    <path d="m94 63 3 12 11 3-11 3-3 12-3-12-12-3 12-3Z"/>
  </g>
  <g transform="rotate(-24 342 162)">
    <circle cx="342" cy="162" r="107" fill="${paper}"/>
    <circle cx="354" cy="174" r="96"/>
    <path fill="none" stroke="${tint}" stroke-width="13" d="M240 139c-151 9-139 51 102 51s253-42 102-51"/>
    <path fill="none" stroke="${paper}" stroke-width="2" d="M238 130c-203 10-145 76 104 76s307-66 104-76"/>
  </g>
  <path d="M0 334q225-112 560 2v24H0Z"/>
  <path fill="${tint}" d="M0 357q233-98 560 3H0Zm111-114 108-38-60 70-5-29Z"/>
  <path fill="${paper}" d="m111 243 108-38-65 41Zm38 10-73 40 65-22Z"/>`)

const study = picture(`
  <path d="M0 255h560v105H0Z" opacity=".2"/>
  <path fill="${paper}" d="M50 230V114a92 92 0 1 1 184 0v116Z"/>
  <path fill="${tint}" d="M50 162q97 18 184-62v130H50Z"/>
  <path d="M50 215q102-16 184-69v84H50Z"/>
  <path stroke="${ink}" stroke-width="7" d="M142 22v208M50 120h184M38 230h208"/>
  <path d="M323 21h209v243H323Z" fill="${ink}"/>
  ${repeat(4, row => `<g transform="translate(333 ${75 + row * 59})">${repeat(13, i => {
    const h = 23 + (i * 19 + row * 13) % 26
    return `<rect x="${i * 15}" y="-${h}" width="11" height="${h}" fill="${[accent, tint, paper][(i + row) % 3]}"/>`
  })}</g>`)}
  <path fill="${ink}" d="M120 296h11v39h-11zm90 0h11v39h-11zm173-8h11v39h-11zm78 0h11v39h-11z"/>
  <rect x="111" y="180" width="118" height="122" rx="27"/>
  <rect x="91" y="248" width="158" height="60" rx="16"/>
  <rect x="112" y="263" width="117" height="31" rx="8" fill="${ink}" opacity=".36"/>
  <path fill="${paper}" d="m118 239 10-41 55 14-12 41zM367 272h119v17H367Z"/>
  <path fill="${ink}" d="M280 319h52v7h-52zm23-153h6v153h-6z"/>
  <path d="M277 112h58l21 63H256Z"/>
  <path d="M382 255h72v10h-72zm14 10h73v7h-73z"/>`)

export const ILLUSTRATIONS = { coffee, house, lake, bag, phone, space, study }
