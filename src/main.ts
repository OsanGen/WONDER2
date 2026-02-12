import './styles.css';
import { runGame } from './game/game';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) {
  throw new Error('App root not found');
}

runGame(app);
