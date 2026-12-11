// Patch notes: what changed between versions of the simulation, in players' words.

export const NOTES_ID = 'v8';

export function notesHtml(): string {
  return `<div class="notes">
  <p class="legend">The third world runs version 8: the players' world. Earlier worlds are kept to visit; you will find them at the bottom of the World page.</p>

  <h3>Every people is a player's</h3>
  <ul>
    <li><b>No more self-running peoples.</b> The world began empty. Every people on the map was founded by a player, or split off from one.</li>
    <li><b>Leaderless peoples.</b> When a realm breaks apart in revolt or civil war, the breakaway has no leader. It defends itself but starts nothing, and anyone without a people can take it up and carry on its story. Left alone for a generation, its towns drift to their neighbours.</li>
    <li><b>After a fall.</b> If your people fall you can lead a leaderless one at once, or found a fresh people after three days.</li>
    <li><b>A year every hour.</b> Time runs much slower, so a look-in once or twice a day keeps you in the story.</li>
  </ul>

  <h3>Standing orders</h3>
  <ul>
    <li>The <b>Realm</b> tab sets how your people are run, until you change it: taxes, where their effort goes, where and how eagerly to settle, the size of the army, and what the scholars study next.</li>
    <li>For every people you know you choose a stance: friend, wary, rival or target. Your people only start wars with rivals and targets.</li>
    <li>Rulers still have a temper: a reckless one may pick a fight you did not order; a cautious one may drag their feet.</li>
    <li>Away for more than ten days? Your people keep their orders but start no wars until you return.</li>
  </ul>

  <h3>Goods and trade</h3>
  <ul>
    <li>Six goods: grain, timber, stone, metal, horses and luxuries, made by the land your towns work.</li>
    <li>Shortages matter: no timber or stone slows building, no metal weakens the army, no luxuries makes larger towns restless.</li>
    <li>Each year peoples trade surpluses along their trade routes, for coin, at prices that rise when the world runs short. The <b>Market</b> tab shows it all.</li>
  </ul>

  <h3>Diplomacy between players</h3>
  <ul>
    <li>Propose a non-aggression pact, an alliance, a trade deal, tribute, a royal marriage, a border agreement, or peace on terms you set, with a short note.</li>
    <li>The other player answers at their next visit; after two days their ruler decides for them.</li>
    <li>The world keeps the agreement. Break your word and every people thinks less of you for years.</li>
  </ul>

  <h3>Your court</h3>
  <ul>
    <li>An heir, a general, a steward and a high priest, each with skill, loyalty and ambition.</li>
    <li>When a seat is empty you choose from three candidates. A skilled general wins battles; a disloyal steward steals; an able heir takes the throne unchallenged.</li>
    <li>Now and then they force a decision: a general who plots for the throne must be dismissed, bought, or watched.</li>
  </ul>

  <h3>War on the map</h3>
  <ul>
    <li>Armies are on the map now. They muster at home, march, meet in battle, lay siege, and need supply: far from home, or in desert, snow and mountains, they starve.</li>
    <li>You set what a war is for: take a town, raid for plunder, conquer, or hold and defend. Your captains do the marching.</li>
    <li>Hills, forests, rivers and walls favour the defender.</li>
    <li><b>Martial is toned down.</b> Its armies fight 8% harder (was 15%) and it keeps a fifth more soldiers (was two fifths). Its far towns still stay loyal, though less than before.</li>
  </ul>

  <h3>Staying in touch</h3>
  <ul>
    <li>Turn on notifications in your council to hear when war comes, a treaty is proposed, or your court needs you.</li>
    <li>The return summary now starts with what is waiting for you.</li>
  </ul>
</div>`;
}
