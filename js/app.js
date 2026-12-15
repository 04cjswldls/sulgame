// js/app.js: 애플리케이션 진입점
import { initThemeManager } from './core/themeManager.js';
import { initDefaultNickname } from './lobby/nicknameGenerator.js';
import { setupCreateRoom } from './lobby/roomCreator.js';
import { setupJoinRoom } from './lobby/roomJoiner.js';

initThemeManager();
initDefaultNickname();
setupCreateRoom();
setupJoinRoom();