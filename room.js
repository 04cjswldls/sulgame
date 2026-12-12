// room.js: 방 생성과 방 참가 기능을 초기화하는 함수

// setupCreateRoom과 setupJoinRoom 불러오기
import {setupCreateRoom} from './roomCreater.js';
import {setupJoinRoom} from './roomJoiner.js';

export function setupRoom() {
    setupCreateRoom();
    setupJoinRoom();
}