# PRD: SKYWAR - 웹 기반 멀티플레이어 비행 전투 시뮬레이터

## 1. 제품 개요

Google Photorealistic 3D Tiles 기반의 브라우저 멀티플레이어 비행 전투 게임.
실제 세계 도시 위를 비행하며 다른 플레이어와 공중전을 벌이는 경험을 제공한다.

**레퍼런스**: fly.pieter.com (Pieter Levels), web-flight-simulator (dimartarmizi)

## 2. 타겟 사용자

- 캐주얼 게이머 (브라우저에서 즉시 플레이)
- 바이브코딩/AI 데모에 관심있는 기술 커뮤니티
- 비행 시뮬레이터 팬

## 3. 핵심 기능

### 3.1 비행 시스템
- **조종**: W/S(스로틀), A/D(러더), 화살표키(롤/피치), V(시점 전환)
- **물리**: 양력, 항력, 중력 기반 간소화 비행 모델
- **시점**: 3인칭 추적, 조종석(1인칭), 자유 카메라

### 3.2 3D 지형
- CesiumJS + Google Photorealistic 3D Tiles (asset 2275207)
- 기존 WORLDVIEW 프로젝트의 Cesium Ion 토큰 재활용
- 전 세계 2,500+ 도시의 포토리얼리스틱 3D 건물/지형

### 3.3 전투 시스템
- Space키로 기관포 발사
- 레이캐스트 기반 히트 판정
- HP 시스템 (100HP, 피격 시 감소)
- 킬/데스 스코어보드

### 3.4 멀티플레이어
- WebSocket 기반 실시간 위치 동기화
- 10Hz 브로드캐스트 (100ms 간격)
- 온라인 플레이어 수 표시
- 실시간 리더보드

### 3.5 HUD
- 속도계 (kts)
- 고도계 (ft)
- 미니맵
- 크로스헤어
- HP 바
- 킬/데스 카운터
- 온라인 플레이어 수
- 리더보드 (TAB)

## 4. 기술 스택

| 레이어 | 기술 |
|---|---|
| 3D 지구/지형 | CesiumJS 1.115 + Google 3D Tiles |
| 항공기/이펙트 | Three.js (CesiumJS 위 오버레이) |
| HUD | HTML/CSS 오버레이 |
| 멀티플레이어 | Python WebSocket (asyncio) |
| 빌드 | Vanilla JS (단일 HTML) |
| 배포 | Static + WebSocket 서버 |

## 5. 기존 자산 재활용

- Cesium Ion Token: `Config/CesiumIonToken.txt`
- API Credentials: `apikey/credentials.json`
- HUD CSS 프레임워크: `css/hud.css` (WORLDVIEW 밀리터리 테마)
- 항공기 Canvas 아이콘: `js/realtime.js`
- Python 서버 패턴: `server.py`

## 6. 비기능 요구사항

- 60fps 목표 (GPU 감지 후 품질 자동 조절)
- 100명 동시 접속 지원
- 모바일 미지원 (데스크톱 브라우저 전용, MVP)
- Chrome/Edge/Safari 최신 버전

## 7. 성공 지표

- 동시 접속 10명 이상 안정 구동
- 3D 도시 위 비행 시 30fps 이상
- 전투 히트 판정 정확도
