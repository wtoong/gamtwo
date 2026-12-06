// 배포하는 개발자가 바꾸는 설정 파일입니다. 선생님은 건드릴 필요가 없습니다.
window.GAMTWO_CONFIG = {
  // 전송 방식: 'trystero' (공개 시그널링 + WebRTC) | 'local' (같은 브라우저 탭끼리, 시험용)
  // 나중에 Cloudflare Durable Object 중계를 붙이면 'relay' 를 추가하세요. (js/transport/index.js)
  transport: 'trystero',
  // 앱 이름공간. 다른 Trystero 앱과 방이 섞이지 않게 합니다.
  appId: 'gamtwo.dokkaebi-gamtu.v1',
  // 학교망이 UDP 를 막을 때 쓸 TURN 서버 (없으면 빈 배열)
  // 예: [{ urls: 'turns:turn.example.com:443', username: 'u', credential: 'p' }]
  turn: [],
  // 시그널링에 쓸 nostr 중계 서버 목록 (비우면 Trystero 기본값)
  relayUrls: [],
  // 연결 진단에 쓰는 STUN 서버
  stun: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'],
  // 선생님 기기가 여는 방 갈래 수. 학생은 이 중 한 곳에 들어가 선생님하고만 연결됩니다.
  slots: 10
}
