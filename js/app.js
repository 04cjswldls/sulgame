// js/app.js: 애플리케이션 진입점
import { initThemeManager } from './core/themeManager.js';
import { setupCreateRoom } from './lobby/roomCreator.js';
import { setupJoinRoom } from './lobby/roomJoiner.js';

initThemeManager();
setupCreateRoom();
setupJoinRoom();