import { useState } from "react";
import TitleScreen from "./components/TitleScreen";
import GameView from "./components/GameView";
import { audio } from "./game/audio";

export default function App() {
  const [screen, setScreen] = useState<"title" | "game">("title");
  const [run, setRun] = useState(0);

  return (
    <div className="w-full h-full bg-black" dir="rtl">
      {screen === "title" ? (
        <TitleScreen
          onStart={() => {
            audio.init();
            audio.play("select");
            audio.setMood("calm");
            setRun((r) => r + 1);
            setScreen("game");
          }}
        />
      ) : (
        <GameView key={run} onExit={() => setScreen("title")} />
      )}
    </div>
  );
}
