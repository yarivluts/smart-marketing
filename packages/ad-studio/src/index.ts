/**
 * The Ad Studio engine (KAN-228..232): planning, AI scripts, Gemini Omni video, assembly and export.
 * Shared by the web app's routes and pages and the API's MCP server, so both run the exact same
 * pipeline. Host apps call {@link configureAdStudioRuntime} once to say how the ORM is connected.
 */
export * from './runtime';
export * from './llm';
export * from './omni';
export * from './tts';
export * from './unified-narration';
export * from './ffmpeg';
export * from './media-storage';
export * from './metering';
export * from './planning';
export * from './planning-sources';
export * from './script-generation';
export * from './vocalize';
export * from './copy-writing';
export * from './search';
export * from './audiences';
export * from './references';
export * from './video-pipeline';
export * from './qa';
export * from './gemini-image';
export * from './image-pipeline';
export * from './image-qa';
export * from './headline-overlay';
export { applyBrandStrip, brandStripColours, canTypesetLanguage, headlineAccent, setHeadline, type AdBrandMark } from './ad-typography';
export * from './autopilot';
export * from './scheduled-runs';
export * from './growth-pilot';
export * from './brief-from-site';
export * from './publish';
export * from './export';
export * from './test-overrides';
export * from './parse';
export * from './view';
export * from './translate';
export * from './brand';
export * from './demo-policy';
export * from './demo-recorder';
export * from './site-scroll';
export * from './demo-browser';
export * from './gallery';
export * from './client-requests';
export * from './site-enrich';
export * from './quick-revise';
export * from './audio-suggestions';
