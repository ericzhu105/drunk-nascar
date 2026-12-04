// GET /api/scores: the top 10. POST: submit a finished school run. See _lib/leaderboard.js.
import { vercel } from './_lib/leaderboard.js';

export default vercel('/api/scores');
