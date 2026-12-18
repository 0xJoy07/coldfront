/**
 * FrostGlass engine: ice crystals growing inward from the edges of a pane,
 * drawn by one WebGL fragment shader over whatever the pane holds.
 *
 * Framework-free and shared byte-for-byte by the Svelte, React and Vue
 * wrappers (see shared-cores.json). Nothing here touches the DOM at import
 * time; `createFrostGlass` is the only entry that needs a browser.
 *
 * The ice has a thickness: 1 at the border, 0 at a lobed front (the distance
 * to the edge, warped by noise). Where it is thick, fine grains of rime merge
 * into a continuous translucent crust; toward the front they break up into
 * specks. Dendrites are rooted on the border at three spacings and grow along
 * the edge normal, branching at about 60 degrees; each family only exists
 * where the ice is thick enough, so every crystal stays attached to the frozen
 * zone and growth simply moves the front inward.
 *
 * Warmth from the pointer is kept in a small grid of cells on the CPU and
 * uploaded as a byte texture. Warmth subtracts from the thickness, so a warm
 * trail is clear glass with a wet rim, and as it cools the ice creeps back in
 * from the trail's edges.
 */
export interface FrostGlassElements {
    /** The canvas the frost is drawn on. It should cover `root`. */
    canvas: HTMLCanvasElement;
    /** The element that hears the pointer. Usually the pane itself. */
    root: HTMLElement;
    /**
     * Optional layer carrying `backdrop-filter: blur()`. The engine writes the
     * frost's shape into its `--fancy-frost-mask` custom property, so the blur
     * follows the frost, including melted trails.
     */
    blurLayer?: HTMLElement | null;
}
export interface FrostGlassLiveOptions {
    /** How far the frost reaches toward the centre, 0..1 of the half short side. */
    coverage?: number;
    /** Seconds the frost takes to grow from the edges on mount. 0 shows it grown. */
    growth?: number;
    /** The pointer melts a trail through the frost. */
    melt?: boolean;
    /** Seconds a fully melted spot takes to freeze over again. */
    refreeze?: number;
    /** Cold tint of the ice, `#rgb` or `#rrggbb`. */
    tint?: string;
    /** Strength of the slow glints on the crystal ridges, 0..1. 0 lets the loop sleep. */
    sparkle?: number;
    /** Frost fully grown and still: no growth, no glints, no melting. */
    reducedMotion?: boolean;
}
export interface FrostGlassInitOptions extends FrostGlassLiveOptions {
    /** Picks the crystal layout. The same seed always grows the same frost. */
    seed?: number;
    /**
     * Lose the WebGL context on destroy. Leave on unless the same canvas element
     * is handed to a second engine afterwards (a context cannot be un-lost).
     */
    releaseContext?: boolean;
}
export interface FrostGlassEngine {
    setOptions(options: FrostGlassLiveOptions): void;
    /** Growth progress 0..1 and whether any warmth is left, for tests. */
    getState(): {
        grown: number;
        warm: boolean;
    };
    destroy(): void;
}
export declare const FROST_GLASS_DEFAULTS: {
    readonly coverage: 0.45;
    readonly growth: 2.4;
    readonly melt: true;
    readonly refreeze: 4;
    readonly tint: "#cfe6ff";
    readonly sparkle: 0.5;
    readonly blur: 3;
    readonly seed: 7;
};
/** Device pixel ratio above this is not worth its fill cost for a soft effect. */
export declare const MAX_PIXEL_RATIO = 2;
/** Longest step the clock integrates, so a background tab does not jump ahead. */
export declare const MAX_STEP: number;
/** Side of one warmth cell, in CSS pixels. */
export declare const HEAT_CELL = 6;
/** Most warmth cells along the longer side of the pane. */
export declare const HEAT_MAX_CELLS = 128;
/** Radius of the warm spot the pointer leaves, in CSS pixels. */
export declare const MELT_RADIUS = 26;
/** Shortest wait between two updates of the blur mask, in milliseconds. */
export declare const MASK_INTERVAL = 66;
/** Frames per second while only the glints move. They are slow; 30 is plenty. */
export declare const SPARKLE_FPS = 30;
/** Parse `#rgb` / `#rrggbb` to 0..1 components; anything else gives the fallback. */
export declare function parseHexColor(value: string | undefined, fallback: readonly [number, number, number]): [number, number, number];
/** The `coverage` prop as used: clamped to 0..1, NaN as 0. */
export declare function clampCoverage(coverage: number): number;
/**
 * Frost front after `elapsed` seconds of a `growth`-second spread, 0..1.
 * Fast at first and settling at the end, the way frost slows as the pane cools.
 */
export declare function growthProgress(elapsed: number, growth: number): number;
/**
 * The CSS stand-in for the frost, shown on the server, before the first frame
 * and without WebGL: a cold vignette reaching `coverage` toward the centre.
 */
export declare function fallbackBackground(tint: string, coverage: number): string;
/** The CSS mask that shapes the blur layer until the engine draws a real one. */
export declare function fallbackMask(coverage: number): string;
/**
 * CSS declarations for the blur layer, as `[property, value]` pairs in
 * kebab-case. The mask reads `--fancy-frost-mask`, which the engine fills with
 * the live frost shape; until then the CSS mask above stands in. `blur` of 0
 * (or less) hides the layer.
 */
export declare function blurLayerDeclarations(blur: number, coverage: number): Array<[string, string]>;
/** `blurLayerDeclarations` as one inline style string. */
export declare function blurLayerStyle(blur: number, coverage: number): string;
/**
 * How frosted a point is, 0..1, from its distance to the nearest edge as a
 * fraction of the half short side, for a front that has reached `reach`.
 * The broad shape the shader's crystals fill; the blur mask uses it directly.
 */
export declare function frostAmount(edgeDistance: number, reach: number): number;
/** Smooth value noise in 0..1, for the ragged edge of the blur mask. */
export declare function valueNoise(x: number, y: number, seed: number): number;
/** Warmth left by the pointer, one value per cell, 0 (frozen) to 1 (melted). */
export interface HeatGrid {
    cols: number;
    rows: number;
    /** Side of one cell in CSS pixels. */
    cell: number;
    data: Float32Array;
}
/** A cold grid sized for a `width` × `height` pane in CSS pixels. */
export declare function createHeatGrid(width: number, height: number): HeatGrid;
/**
 * Warm the grid along the segment from (x0, y0) to (x1, y1), CSS pixels, with
 * a soft round brush of `radius`. Warmth adds up to 1 and never beyond, so a
 * slow pointer clears the frost while a quick swipe only thins it.
 */
export declare function depositHeat(grid: HeatGrid, x0: number, y0: number, x1: number, y1: number, radius: number, amount: number): void;
/**
 * Cool the grid by `dt` seconds: a fully melted cell takes `refreeze` seconds
 * to freeze again. Returns true while any warmth is left.
 */
export declare function coolHeat(grid: HeatGrid, dt: number, refreeze: number): boolean;
/** Seeded generator, so a `seed` always lays out the same frost. */
export declare function mulberry32(seed: number): () => number;
export declare const VERTEX_SHADER = "\nattribute vec2 aPos;\nvoid main() { gl_Position = vec4(aPos, 0.0, 1.0); }\n";
export declare const FRAGMENT_SHADER = "\nprecision highp float;\n\nuniform vec2 uRes;\nuniform float uScale;\nuniform float uReach;\nuniform float uTime;\nuniform float uSparkle;\nuniform vec3 uTint;\nuniform vec2 uSeed;\nuniform sampler2D uHeat;\nuniform vec2 uHeatSpan;\nuniform vec2 uHeatCells;\nuniform float uRadius;\n\nvec2 size;\nfloat halfSide;\n\nfloat hash(vec2 p) {\n\tp = fract(p * vec2(123.34, 456.21) + uSeed);\n\tp += dot(p, p + 45.32);\n\treturn fract(p.x * p.y);\n}\n\nfloat noise(vec2 p) {\n\tvec2 i = floor(p);\n\tvec2 f = fract(p);\n\tvec2 u = f * f * (3.0 - 2.0 * f);\n\treturn mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),\n\t\tmix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);\n}\n\nfloat fbm(vec2 p) {\n\tfloat v = 0.0;\n\tfloat a = 0.5;\n\tfor (int i = 0; i < 4; i++) {\n\t\tv += a * noise(p);\n\t\tp = mat2(1.6, 1.2, -1.2, 1.6) * p;\n\t\ta *= 0.5;\n\t}\n\treturn v;\n}\n\n// Distance to the nearest edge, as a fraction of the half short side.\n// Distance inside the pane's rounded rectangle, in CSS pixels, so the ice\n// follows the corners instead of piling up in the clipped-off square ones.\nfloat inset(vec2 p) {\n\tvec2 h = size * 0.5;\n\tfloat r = min(uRadius, min(h.x, h.y));\n\tvec2 q = abs(p - h) - (h - r);\n\treturn r - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);\n}\n\nfloat edgeDistance(vec2 p) {\n\treturn inset(p) / halfSide;\n}\n\n// Unit vector pointing away from the nearest edge.\nvec2 inward(vec2 p) {\n\tfloat dx = min(p.x, size.x - p.x);\n\tfloat dy = min(p.y, size.y - p.y);\n\tif (dx < dy) return vec2(p.x < size.x * 0.5 ? 1.0 : -1.0, 0.0);\n\treturn vec2(0.0, p.y < size.y * 0.5 ? 1.0 : -1.0);\n}\n\n// Warmth between cell centres, blended with a smoothstep weight instead of the\n// hardware's straight line, so a warm spot is round rather than octagonal.\nfloat heatAt(vec2 p) {\n\tvec2 g = p / (uHeatSpan / uHeatCells) - 0.5;\n\tvec2 i = floor(g);\n\tvec2 f = g - i;\n\tf = f * f * (3.0 - 2.0 * f);\n\tvec2 inv = 1.0 / uHeatCells;\n\tfloat a = texture2D(uHeat, (i + 0.5) * inv).r;\n\tfloat b = texture2D(uHeat, (i + vec2(1.5, 0.5)) * inv).r;\n\tfloat c = texture2D(uHeat, (i + vec2(0.5, 1.5)) * inv).r;\n\tfloat d = texture2D(uHeat, (i + 1.5) * inv).r;\n\treturn mix(mix(a, b, f.x), mix(c, d, f.x), f.y);\n}\n\n// Where p sits relative to its nearest edge: x runs along that edge, y is the\n// distance into the pane in CSS pixels. Each edge gets its own stretch of x so\n// the four borders do not repeat one another.\nvec2 edgeFrame(vec2 p) {\n\tfloat left = p.x;\n\tfloat right = size.x - p.x;\n\tfloat top = p.y;\n\tfloat bottom = size.y - p.y;\n\tfloat m = min(min(left, right), min(top, bottom));\n\tfloat r = inset(p);\n\tif (m == left) return vec2(p.y, r);\n\tif (m == right) return vec2(p.y + 3000.0, r);\n\tif (m == top) return vec2(p.x + 6000.0, r);\n\treturn vec2(p.x + 9000.0, r);\n}\n\n// One family of dendrites rooted on the border, every `spacing` pixels along\n// it. Each has a spine growing inward (bent by noise, leaning a little), and\n// side branches leaving it at about 60 degrees, longest where the ice is\n// thick. `reachT` is how thick the ice must be for this family to exist, so\n// small growth only fills in behind the big dendrites.\n// x: bright ridge, y: shadow beside it (the side away from the light).\nvec2 dendrites(vec2 f, float spacing, float salt, float thick, float lead, float width) {\n\tvec2 acc = vec2(0.0);\n\tfloat aa = 0.8 / uScale;\n\tfloat k0 = floor(f.x / spacing);\n\tfor (int i = -1; i <= 1; i++) {\n\t\tfloat k = k0 + float(i);\n\t\tfloat h1 = hash(vec2(k, salt));\n\t\tfloat h2 = hash(vec2(k, salt + 7.0));\n\t\tfloat h3 = hash(vec2(k, salt + 13.0));\n\t\t// Some roots never sprout, so the border is not a comb.\n\t\tif (h3 < 0.18) continue;\n\t\tfloat h4 = hash(vec2(k, salt + 19.0));\n\t\t// Some dendrites stop short near the border; others run past the haze\n\t\t// front by up to `lead`.\n\t\tfloat alive = thick - (1.0 - h4) * 0.4 + lead * h2;\n\t\tif (alive <= 0.0) continue;\n\t\tfloat r = f.y;\n\t\tfloat centre = (k + 0.2 + 0.6 * h1) * spacing;\n\t\tfloat lean = (h2 - 0.5) * 0.7;\n\t\tfloat bend = (noise(vec2(r * 0.02, k * 3.1 + salt)) - 0.5) * spacing * 0.28;\n\t\t// A slow curve on top of the lean, different for every dendrite.\n\t\tfloat curve = (h4 - 0.5) * 0.004 * r * r;\n\t\tfloat x = f.x - centre - r * lean - bend - curve;\n\t\tfloat ax = abs(x);\n\t\tfloat tipFade = smoothstep(0.0, 0.12, alive);\n\t\tfloat w = width * mix(0.45, 1.0, clamp(thick, 0.0, 1.0));\n\t\tfloat spine = 1.0 - smoothstep(w, w + aa * 2.0, ax);\n\t\t// Shadow on one side of the spine only: that is what reads as relief.\n\t\tfloat sx = x * sign(lean + 1e-3);\n\t\tfloat spineShade = smoothstep(w, w + aa, sx) * (1.0 - smoothstep(w + 0.8, w + 2.0, sx));\n\t\t// Side branches, swept toward the growth direction.\n\t\tfloat gap = spacing * (0.09 + 0.05 * h1);\n\t\t// The two sides alternate, and some branches never grow.\n\t\tfloat side = x > 0.0 ? 0.5 : 0.0;\n\t\tfloat b = (r - ax * 0.58) / gap + side;\n\t\tfloat bi = floor(b);\n\t\tfloat hb = hash(vec2(bi + side * 2.0, k + salt));\n\t\tfloat hb2 = hash(vec2(bi + side * 2.0, k + salt + 5.0));\n\t\tfloat reach = spacing * (0.12 + 0.4 * hb * hb) * smoothstep(-0.05, 0.7, thick);\n\t\tfloat branch = 0.0;\n\t\tfloat branchShade = 0.0;\n\t\tif (ax < reach && hb > 0.22) {\n\t\t\t// Each branch sits off-centre in its slot and leaves at its own angle.\n\t\t\tfloat at = 0.5 + (hb2 - 0.5) * 0.5 + ax * (hb - 0.5) * 0.12 / gap;\n\t\t\tfloat fb = (fract(b) - at) * gap * 0.86;\n\t\t\tfloat bw = width * 0.55 * (1.0 - 0.6 * ax / reach);\n\t\t\tfloat fade = 1.0 - ax / reach;\n\t\t\tbranch = (1.0 - smoothstep(bw, bw + aa * 2.0, abs(fb))) * fade;\n\t\t\tbranchShade = smoothstep(bw, bw + aa, fb) * (1.0 - smoothstep(bw + 0.7, bw + 1.6, fb)) * fade;\n\t\t}\n\t\tacc.x = max(acc.x, max(spine, branch * 0.85) * tipFade);\n\t\tacc.y = max(acc.y, max(spineShade, branchShade * 0.7) * tipFade);\n\t}\n\treturn acc;\n}\n\nvoid main() {\n\tsize = uRes / uScale;\n\thalfSide = 0.5 * min(size.x, size.y);\n\tvec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;\n\n\tfloat heat = heatAt(p);\n\n\t// Thickness of the ice: 1 at the border, 0 at the front. The front is lobed:\n\t// the distance to the edge is warped by two octaves of noise.\n\tfloat d = edgeDistance(p) + (fbm(p * 0.006) - 0.5) * 0.5 + (fbm(p * 0.03 + 5.0) - 0.5) * 0.08;\n\tfloat thick = (uReach - d) / 0.45;\n\t// Warmth thins the ice. A warm spot loses its edge first on the way in and\n\t// gets it back last, so refreezing creeps in from the rim of the trail.\n\t// The melt edge wanders like the frost front, so a trail is never a clean blob.\n\tfloat melted = max(0.0, heat * 2.2 + (fbm(p * 0.035 + 7.0) - 0.5) * 0.9 * smoothstep(0.0, 0.2, heat));\n\tfloat t = thick - melted;\n\n\t// Dendrites follow the edge normal, with a light warp so no spine is straight.\n\tvec2 warp = vec2(fbm(p * 0.013 + 3.1), fbm(p * 0.013 + 8.7)) - 0.5;\n\tvec2 f = edgeFrame(p + warp * 18.0);\n\tvec2 big = dendrites(f, 96.0, 1.0, t, 0.22, 0.85);\n\tvec2 mid = dendrites(f + vec2(31.0, 0.0), 41.0, 2.0, t - 0.25, 0.08, 0.6);\n\tvec2 fine = dendrites(f + vec2(13.0, 0.0), 17.0, 3.0, t - 0.5, 0.0, 0.42);\n\tfloat ridge = max(big.x, max(mid.x * 0.75, fine.x * 0.5));\n\t// Shadow only where there is ice, so no grey halo forms past the front.\n\tfloat shade = max(big.y, max(mid.y * 0.7, fine.y * 0.45)) * (1.0 - ridge) * smoothstep(0.0, 0.3, t);\n\t// Roots fade into the rime right at the border, so no crystal is cut off\n\t// as a bright sliver where the rounded corner clips the pane.\n\t// Corners are left to the rime: there the two edge frames meet and a\n\t// leaning spine would be stretched into a bright wedge.\n\tvec2 toCorner = min(p, size - p);\n\tfloat corner = smoothstep(8.0, 30.0 + uRadius, length(toCorner));\n\tfloat rooted = smoothstep(0.5, 6.0, inset(p)) * corner;\n\tridge *= rooted;\n\tshade *= rooted;\n\t// Thin ice is faint and cool; thick ice is bright.\n\tfloat body = clamp(t, 0.0, 1.0);\n\tridge *= 0.35 + 0.65 * body;\n\n\t// Rime: fine grains, thresholded by thickness, so the ice is a continuous\n\t// granular crust at the border that breaks up into specks toward the front.\n\tfloat grain = noise(p * 1.1 + 11.0) * 0.55 + noise(p * 2.6 + 4.0) * 0.45;\n\tfloat rime = smoothstep(0.98 - body * 0.8, 1.2 - body * 0.8, grain) * smoothstep(0.0, 0.08, t);\n\tfloat haze = smoothstep(0.02, 0.45, t) * (0.55 + 0.45 * fbm(p * 0.03 + 2.0));\n\n\t// Three inks: a cold blue-grey for the haze and rime, white for the ridges,\n\t// and a deeper blue-grey for their shadow side. The greys are what make the\n\t// ice read on a white pane; the whites carry it on a dark one.\n\tvec3 frostInk = mix(vec3(0.80, 0.86, 0.93), uTint, 0.5);\n\tvec3 deep = mix(vec3(0.34, 0.43, 0.56), uTint * 0.5, 0.35);\n\tfloat aHaze = haze * 0.2 + rime * (0.06 + 0.12 * body);\n\tfloat aRidge = ridge * 0.8;\n\tfloat aShade = shade * (0.3 + 0.2 * body);\n\n\t// The melted trail: clear glass inside, a thin bright meniscus where the\n\t// water meets the ice, and a slightly darker water edge just inside it.\n\tfloat e = 3.0;\n\tvec2 grad = vec2(heatAt(p + vec2(e, 0.0)) - heatAt(p - vec2(e, 0.0)),\n\t\theatAt(p + vec2(0.0, e)) - heatAt(p - vec2(0.0, e))) / (2.0 * e);\n\tfloat slope = max(length(grad) * 2.2, 1e-3);\n\t// Pixels from the line where the trail just clears the ice.\n\tfloat edge = (melted - thick) / slope;\n\tfloat wetZone = step(0.02, heat) * smoothstep(0.05, 0.25, thick);\n\tfloat meniscus = (1.0 - smoothstep(0.0, 1.1, abs(edge))) * wetZone;\n\tfloat waterEdge = (1.0 - smoothstep(0.0, 2.5, abs(edge - 3.0))) * wetZone;\n\t// The rim is not a drawn outline: it comes and goes along its length.\n\tfloat along = smoothstep(0.3, 0.75, fbm(p * 0.045 + 13.0));\n\tfloat aMeniscus = meniscus * 0.4 * along;\n\tfloat aWater = waterEdge * 0.14 * (0.4 + 0.6 * along);\n\n\tvec3 col = frostInk * aHaze + vec3(1.0) * aRidge + deep * aShade\n\t\t+ vec3(1.0) * aMeniscus + deep * aWater;\n\tfloat alpha = aHaze + aRidge + aShade + aMeniscus + aWater;\n\n\t// Slow glints, only on thick ridges: a tiny four-pointed star in a few cells.\n\tvec2 sc = floor(p / 13.0);\n\tfloat sh = hash(sc + 71.0);\n\tif (uSparkle > 0.0 && sh > 0.9 && ridge > 0.45) {\n\t\tvec2 sp = (sc + 0.5) * 13.0;\n\t\tvec2 dd = abs(p - sp);\n\t\tfloat star = exp(-dot(dd, dd) / 2.0) + (exp(-dd.x * dd.x / 0.35) * exp(-dd.y / 3.0) + exp(-dd.y * dd.y / 0.35) * exp(-dd.x / 3.0)) * 0.5;\n\t\tfloat phase = sh * 91.0 + uTime * (0.35 + 0.5 * hash(sc + 3.0));\n\t\tfloat glint = pow(max(0.0, sin(phase)), 18.0) * uSparkle * body;\n\t\tcol += vec3(1.0) * star * glint;\n\t\talpha += star * glint;\n\t}\n\n\talpha = clamp(alpha, 0.0, 0.94);\n\tcol = min(col, vec3(alpha));\n\tgl_FragColor = vec4(col, alpha);\n}\n";
/**
 * Start the frost on `canvas`, listening to the pointer on `root`. Returns
 * `null` when WebGL is unavailable or the shader does not compile, so a
 * wrapper can leave its fallback showing.
 */
export declare function createFrostGlass(elements: FrostGlassElements, options?: FrostGlassInitOptions): FrostGlassEngine | null;
