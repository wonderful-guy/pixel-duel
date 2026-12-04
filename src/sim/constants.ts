// Shared numbers for the simulation. One frame is 1/60 s.

export const VIEW_W = 320;
export const VIEW_H = 224;
export const STAGE_W = 480;
export const FLOOR_Y = 196;
export const WALL = 12;
// Fighters can not walk further apart than this, so both always fit on screen.
export const MAX_SEPARATION = 250;

export const GRAVITY = 0.45;
export const PREJUMP_FRAMES = 3;
export const KNOCKBACK_FRICTION = 0.82;

export const ROUND_SECONDS = 60;
export const ROUND_FRAMES = ROUND_SECONDS * 60;
export const INTRO_FRAMES = 110;
export const KO_FRAMES = 170;
export const FINISH_WINDOW_FRAMES = 300;
export const FINISHER_FRAMES = 190;
export const OVERDRIVE_FRAMES = 250;
export const WINS_NEEDED = 2;
// Drawn rounds are replayed, but the match stops after this many rounds.
export const MAX_ROUNDS = 5;

export const KNOCKDOWN_LIE_FRAMES = 34;
export const GETUP_FRAMES = 14;

// A button press is remembered for this many frames if the fighter can not act yet.
export const PRESS_BUFFER_FRAMES = 8;
// A special move motion must be finished within this many frames.
export const MOTION_WINDOW_FRAMES = 28;
export const FINISHER_INPUT_FRAMES = 90;
export const OVERDRIVE_INPUT_FRAMES = 150;
export const INPUT_HISTORY = 16;

export const CHIP_DIVISOR = 8;
export const COMBO_SCALE = [1, 1, 0.8, 0.65, 0.5, 0.4];
export const MAX_JUGGLE_HITS = 4;
