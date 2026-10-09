/** Tracing settings: what the sliders edit. `colors` and `blur` map straight onto the library's options. */
export const PRESETS = {
  logo: { colors: 8, precision: 1, specks: 8, blur: 0 },
  detailed: { colors: 48, precision: 0.5, specks: 0, blur: 0 },
  mono: { colors: 2, precision: 1, specks: 12, blur: 0 },
  gray: { colors: 7, precision: 1, specks: 8, blur: 2, gray: true },
  smooth: { colors: 16, precision: 2, specks: 16, blur: 5 },
};

/** The options object for imagetracerjs. */
export function tracerOptions({ colors, precision, specks, blur, gray }) {
  return {
    numberofcolors: colors,
    ltres: precision,
    qtres: precision,
    pathomit: specks,
    blurradius: blur,
    blurdelta: 64,
    // Sampling 0 uses a fixed palette, which gives clean greys; 2 samples the picture's own colours.
    colorsampling: gray ? 0 : 2,
    colorquantcycles: gray ? 1 : 3,
    strokewidth: 0,
    roundcoords: 1,
    linefilter: precision >= 2,
    rightangleenhance: true,
  };
}

export const MAX_SIDES = [600, 1000, 1600, 2400];
