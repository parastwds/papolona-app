// One step counter runs through the intro: 5 opening screens (1–5), then the
// intro video (6), after which sign-up opens. The 8 questionnaire questions
// come later, once the apprentice's Singles and Twins are done, counted on
// their own (1–8).
export const OPENING_STEPS = 5;
export const QUESTIONNAIRE_STEPS = 8;
export const INTRO_VIDEO_STEP = OPENING_STEPS + 1;
export const TOTAL_INTRO_STEPS = INTRO_VIDEO_STEP;

// Mark's narrated intro video (a Vimeo link or a direct video URL), shown on
// its own intro screen. Leave empty to show a "coming soon" card.
export const INTRO_VIDEO_URL = 'https://vimeo.com/1242270567';
