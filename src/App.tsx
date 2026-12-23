import { GameplayCueOverlay } from './stage/GameplayCueOverlay';
import { OrigamiStage3D } from './stage/OrigamiStage3D';
import { useGameStore } from './state/useGameStore';
import { GameplayHUD } from './ui/GameplayHUD';
import { KeyGuideOverlay } from './ui/KeyGuideOverlay';
import { MainMenu } from './ui/MainMenu';
import { MemoryPostcard } from './ui/MemoryPostcard';

export default function App() {
  const screen = useGameStore((s) => s.screen);

  return (
    <>
      <OrigamiStage3D />
      <GameplayCueOverlay />
      {screen === 'MENU' && <MainMenu />}
      {screen === 'WARMUP_GUIDE' && <KeyGuideOverlay />}
      {screen === 'PLAYING' && <GameplayHUD />}
      {screen === 'POSTCARD' && <MemoryPostcard />}
    </>
  );
}
