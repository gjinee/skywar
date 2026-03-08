# MVP 스코프: SKYWAR v0.1

## Phase 1: 싱글플레이어 비행 (현재)

### 필수 구현
1. **CesiumJS 3D 지구** - Google Photorealistic 3D Tiles 렌더링
2. **비행기 모델** - Three.js 기본 제트기 형상 (Canvas/geometry)
3. **비행 물리** - 스로틀, 피치, 롤, 요 (간소화)
4. **키보드 조작** - W/S/A/D + 화살표 + Space + V
5. **HUD** - 속도, 고도, 크로스헤어
6. **시점 전환** - 3인칭/1인칭 토글 (V키)

### 제외 (Phase 2)
- 멀티플레이어
- 전투 시스템
- 리더보드
- 사운드

## Phase 2: 전투 + 멀티플레이어

### 추가 구현
1. **기관포** - Space 발사, 레이캐스트 히트
2. **HP 시스템** - 100HP, 피격 시 데미지
3. **WebSocket 서버** - 위치 동기화 10Hz
4. **멀티플레이어** - 다른 플레이어 비행기 표시
5. **리더보드** - 킬/데스 실시간 순위
6. **사운드** - 엔진음, 총성, 바람소리

## Phase 3: 폴리시

- 미니맵
- 비행기 선택
- Share Location (특정 도시로 이동)
- 모바일 터치 지원
- 광고/수익화

---

## 기술 아키텍처 (Phase 1)

```
index.html
├── CesiumJS CDN (1.115)
├── Three.js CDN
├── css/
│   └── hud.css          (WORLDVIEW HUD 기반 변환)
├── js/
│   ├── main.js          (진입점, 초기화)
│   ├── flight.js        (비행 물리 엔진)
│   ├── aircraft.js      (Three.js 비행기 모델)
│   ├── camera.js        (시점 관리)
│   ├── hud.js           (HUD 업데이트)
│   └── input.js         (키보드 입력)
```

## 시작점 데이터

- **Cesium Ion Token**: 기존 WORLDVIEW 토큰 재사용
- **초기 위치**: 시드니 하버 (lat: -33.857, lon: 151.215, alt: 500)
- **대체 위치**: 서울 (lat: 37.55, lon: 126.99, alt: 500)
