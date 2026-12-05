// @ts-check
/**
 * Le repeint de l'aperçu (D115), sur les pixels d'une région de la capture : un aperçu, pas une preuve. Écrit sans
 * import ni fermeture : l'écran de la revue en recopie le texte dans sa page, et les tests le jouent sous Node.
 *   - En proportion : un pixel qui mêle la couleur d'aujourd'hui et sa voisine (le lissage d'un texte, le bord d'un
 *     aplat) garde son mélange, avec la nouvelle couleur à la place de l'ancienne. Un pixel hors de ce mélange ne bouge
 *     pas.
 *   - La voisine : le fond pour un texte, le texte posé dessus pour un fond ; à défaut, la couleur la plus présente de
 *     la région hors de celle d'aujourd'hui (`dominante`), ou rien : seuls les pixels proches changent.
 *   - D'un seul tenant : seuls changent les pixels du mélange reliés au bord de la région par d'autres pixels du
 *     mélange. Une photo posée sur un fond, bordée d'autres couleurs, ne change pas, même là où elle a sa teinte.
 *   - Une image ou un dégradé : moins de PART des pixels sont dans le mélange ; rien n'est repeint, et l'écran le dit.
 *     Un fond dont une photo ou une carte couvre une part se repeint autour d'elles.
 */

/**
 * @typedef {[number, number, number]} Rvb
 * @typedef {{ vieux: Rvb, nouveau: Rvb, autre: Rvb | 'dominante' | null, autreNouveau?: Rvb | null }} Repeint
 *   vieux : la couleur d'aujourd'hui ; nouveau : celle du rôle ; autre : la voisine ; autreNouveau : ce qu'elle devient
 */

/**
 * Repeint une région RGBA en place, si elle s'y prête.
 * @param {Uint8ClampedArray} px @param {Repeint} o @param {number} [largeur]  la largeur de la région ; sans elle, pas
 *   de tri d'un seul tenant
 * @returns {{ repeint: boolean, part: number }}  part : la part des pixels dans le mélange
 */
export function repeindre(px, o, largeur) {
  const TOLERANCE = 28;
  const PART = 0.2;
  const n = px.length / 4;
  if (!n) return { repeint: false, part: 0 };
  const [vr, vg, vb] = o.vieux;
  /** @type {number[] | null} */
  let autre = null;
  if (o.autre === 'dominante') {
    // La couleur la plus présente hors de celle d'aujourd'hui, par cases de 16 sur chaque canal.
    /** @type {Map<number, number[]>} */
    const cases = new Map();
    for (let i = 0; i < px.length; i += 4) {
      if (Math.hypot(px[i] - vr, px[i + 1] - vg, px[i + 2] - vb) < TOLERANCE) continue;
      const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
      const c = cases.get(k) ?? [0, 0, 0, 0];
      c[0] += px[i];
      c[1] += px[i + 1];
      c[2] += px[i + 2];
      c[3]++;
      cases.set(k, c);
    }
    let meilleure = null;
    for (const c of cases.values()) if (!meilleure || c[3] > meilleure[3]) meilleure = c;
    autre = meilleure ? [meilleure[0] / meilleure[3], meilleure[1] / meilleure[3], meilleure[2] / meilleure[3]] : null;
  } else if (o.autre) autre = [...o.autre];
  const autreNouveau = o.autreNouveau ?? autre;
  const [nr, ng, nb] = o.nouveau;
  // La part de chaque pixel qui vient de la couleur d'aujourd'hui, ou -1 hors du mélange.
  const parts = new Float32Array(n);
  let dedans = 0;
  for (let k = 0; k < n; k++) {
    const i = k * 4;
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
    let a = -1;
    if (autre) {
      const [dr, dg, db] = [vr - autre[0], vg - autre[1], vb - autre[2]];
      const l2 = dr * dr + dg * dg + db * db;
      const t = l2 ? Math.min(1, Math.max(0, ((r - autre[0]) * dr + (g - autre[1]) * dg + (b - autre[2]) * db) / l2)) : 1;
      if (Math.hypot(r - (autre[0] + t * dr), g - (autre[1] + t * dg), b - (autre[2] + t * db)) < TOLERANCE) a = t;
    } else if (Math.hypot(r - vr, g - vg, b - vb) < TOLERANCE) a = 1;
    parts[k] = a;
    if (a >= 0) dedans++;
  }
  // D'un seul tenant : depuis les pixels du mélange posés au bord, de proche en proche.
  if (largeur) {
    const hauteur = n / largeur;
    const relie = new Uint8Array(n);
    const pile = [];
    for (let k = 0; k < n; k++) {
      const x = k % largeur;
      const y = (k - x) / largeur;
      if ((x === 0 || y === 0 || x === largeur - 1 || y === hauteur - 1) && parts[k] >= 0) {
        relie[k] = 1;
        pile.push(k);
      }
    }
    while (pile.length) {
      const k = /** @type {number} */ (pile.pop());
      const x = k % largeur;
      for (const v of [x > 0 ? k - 1 : -1, x < largeur - 1 ? k + 1 : -1, k - largeur, k + largeur]) {
        if (v < 0 || v >= n || relie[v] || parts[v] < 0) continue;
        relie[v] = 1;
        pile.push(v);
      }
    }
    dedans = 0;
    for (let k = 0; k < n; k++) {
      if (!relie[k]) parts[k] = -1;
      else dedans++;
    }
  }
  const part = dedans / n;
  if (part < PART) return { repeint: false, part };
  for (let k = 0; k < n; k++) {
    const a = parts[k];
    if (a < 0) continue;
    const i = k * 4;
    const [ar, ag, ab] = autreNouveau ?? [px[i], px[i + 1], px[i + 2]];
    if (autreNouveau) {
      px[i] = Math.round(a * nr + (1 - a) * ar);
      px[i + 1] = Math.round(a * ng + (1 - a) * ag);
      px[i + 2] = Math.round(a * nb + (1 - a) * ab);
    } else {
      px[i] = nr;
      px[i + 1] = ng;
      px[i + 2] = nb;
    }
  }
  return { repeint: true, part };
}
