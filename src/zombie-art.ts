// The sheet exporter uses this palette. The original grids remain available while the sheet loads.
// Each row starts at the same left edge. Dots leave the canvas transparent.
const walker = [
  "...#####",
  "..#hHgHH#",
  ".#HGGGGgH#",
  ".#GggGGGg#",
  ".#g##gg##g#",
  ".#g#egge#g#",
  ".#gggGggg#",
  "..#gg###g#",
  "..#hgtt##",
  ".#TtTtt#gg#",
  ".#TtTt#ggg#",
  ".#tTttt##",
  "..#pppp#",
  "..#p##p#",
  "..###.##",
];

// The Walker pulls its hands up, then opens its jaw and reaches past
// its usual silhouette. Keep its feet on the same baseline in all poses.
export const snarl = [
  "....#####",
  "...#hHgHH#",
  "..#HGGGGgH#",
  "..#GggGGGg#",
  "..#g##gg##g#",
  "..#g#Egge#g#",
  "..#gggGggg#..#",
  "...#g#ww##..#g#",
  ".##hg#rr#..#Gg#",
  "#gg#Tt###.#gg#",
  "#GggTttt##gg#",
  ".##TtTtttt##",
  "...#tTttt#",
  "....#pppp#",
  "....#p##p#",
  "....###.##",
];
export const chomp = [
  ".......#####",
  "......#hHgHH#",
  ".....#HGGGGgH#",
  ".....#GggGGGg#",
  ".....#g###gg###",
  ".....#g#Eegg#E#",
  ".....#ggggGggg#",
  "....##g##w#w##",
  "...#Tttg#rRRrr#...#",
  "..#TtTtt##w#w####Gg#",
  "..#tTtt#GGgggggggg#",
  "...#ttt#ggg#######",
  "....#pppp##",
  "....#p##p#",
  "....###.##",
];

// Long, low silhouette. The loose scarf and claws lean into the run.
const runner = [
  ".........####",
  "......###rRTT#",
  ".....#RRTTRrrr#",
  ".##.##rrr##Ggg##",
  "#TTT#hGGggg###g#",
  ".##R#hgg##g#eeg#",
  "...##hgg#ee#ggg#",
  "..#Tt#hgghh#www#",
  ".#TrRt####g#r##",
  "#g#tTR#Gg##gw#..##",
  "#h#ppp#hgg######w#",
  ".#pp##pp#hggggaww#",
  "#ph#..#p##hh#ww##",
  "###...#######",
];
const brute = [
  ".......######",
  "......#GhGGGG#",
  ".....#gGGggGGg#",
  ".....#g##hgg##g#",
  "..####g###hh###g#",
  ".#GGG##g#eehg#e#",
  "#GGggg#ggggGGgg#",
  "#Ggggh#h######g#",
  "#ghggg##w#w#w##",
  ".##hghg#ghggg#t###",
  "#cccC##t#####T#gGg#",
  "#C#cc##TTtTttT#ggg#",
  "#C####Tt#TRt#T#hhg#",
  "#GGGGg#TttRtTt##h#",
  "#Gg#g#g#tt#######",
  "#gg#g#g#ppPppp#",
  ".#hghh#pp##ppp#",
  "..#####hh##hhh#",
  ".....####.####",
];
const armored = [
  ".....########",
  "....#wcTTTTTt#",
  "...#wcTCTCTTtt#",
  "...#cTtTtTtttt#",
  "..##C###########",
  "..#CccTTTTTTTtc#",
  "..#C#geeGGg#ee##",
  "..#C#g#ggGgggh#",
  "...##gh#ww##gh#",
  "..#TT#hg#rr#h###",
  ".#TcTt#######cTC#",
  "#TcTtct#ccTTtTtt#",
  "#Ttggg##C######C#",
  ".#hgg##c#CCCCCCt#",
  "..###tt#cTTwTTTt#",
  "...#ppp#cTwwwTTt#",
  "...#ptp#cTTwTTTt#",
  "...#tTt##CttttC#",
  "..#####..######",
];
// An opened rib cage and an exposed spine, with two scythe-shaped hands.
const ravager = [
  ".....#.....#",
  "....#w#...#w#.###",
  "....#aw###aw##Ggg#",
  "..#..#aRRTT#Ggggg#",
  ".#w##RTrRTr#gh####",
  "..#aw#RtrTThg#eeE#",
  "...#aRrrR#ggh####g#",
  "#..#tR#R#gh##aww#",
  "#w##R#Tt#h##Rrr##",
  ".#aw#T##w#wwww#..#",
  "..#rRt#waR####..#w#",
  ".#TrT##rRwaR##.#w#",
  "#RT#t#warrww##Rg#",
  "#r##T#rRwa##Rgr#",
  "#a#.##tR#R#####",
  "#w#.#g#pp##p#",
  ".#.#gg##p##p#",
  "...#ww###.#wh#",
  "....##....####",
];
const lasher = [
  "...###....##",
  "..#TtT#..#Tt#",
  "...#tT###tT#....##",
  ".##.#tThggh##..#Tt#",
  "#Tt##hGGgGgg#.#Tt#",
  "#t##gG######g#t#",
  ".#.#gg#reeR#g##",
  "...#hg#eEee#h#..###",
  "...#hgg#Rr#gh#.#TtT#",
  ".###hhgggggh#..#t#t#",
  "#TtT###aaa###.#tT#.#",
  "#t#tT#tRrRt###Tt#",
  ".#.#tT#TR#tTTTt#",
  "..#T##ttTt####..##",
  ".#Tt#T#ttt#gg###Tt#",
  ".#t#t#pppp##gggT##",
  ".#Tt#pp##p######",
  "..###hh##hh#",
  ".....##.###",
];
const bloater = [
  ".......####",
  "......#gGGg#..##",
  ".....#Gggggg##nG#",
  "...###g##gg##gG#",
  "..#GnGg#egge#g###",
  ".#hGGhggh##hg#GnG#",
  "..#hh##g#aaw#gGGg#",
  ".#hgtT##g##gg#hhg#",
  "#Ggg#tT#RRr#Tt#hg#",
  "#gg#h#ggGGGGgg#hg#",
  "#gh#ggGnnGGnGgg#h#",
  "#hg#ggGGGgGGGgg#hh#",
  "#hg#hghg#ggh#gg#hg#",
  ".###gh#hr##rhhg###",
  "...#hggGGggggh#",
  "....##hhgghh##",
  "....#ppp##ppp#",
  "....#hh#..#hh#",
  "....###...####",
];

// Two heavy fists in broken restraints. Draw matching halves of the torso,
// then break the symmetry with a torn cheek, rivets and a scar over one eye.
const half = [
  "..............#####",
  "............##ggGGG",
  "...........#hggGGGG",
  "..........#hggGgggg",
  ".......####hgggggGh",
  ".....##RRT#hgg#hhgg",
  "....#RRTRt#hg######",
  "...#TRRrtT#hg#rRRr#",
  "..#TTRrrr#hhg#eEee#",
  "..#RrtRRR#hggg####h",
  ".#rRRTTRt#hgghgggh#",
  ".#RRTTrrt#hhg#hgh##",
  ".#RTrRrt#r#hg######",
  ".#rrTTrR#R#hg#waww#",
  "#TrRrRr#TT#hg#rrrrr",
  "#RrTTR#rRRr#h#aw#aa",
  "#rrTrr#TtRR#hh#####",
  ".#rRr#tRrTrR##hghhh",
  ".####rRTTrRrrr#####",
  "#wcCc##rTr#wwwwaa##",
  "#ccCwcC#rtR###aaRrr",
  "#C#CccC#tTR#wwwwwaa",
  "#Ct##C##rRT#R##aarR",
  "#CccC#.#trR#awwwwar",
  ".####..#htr##rrr#rT",
  "#GGggg#.#hh##CC###r",
  "#Gggggg#####Cc#pp##",
  "#g#g#gg#..#CC#ppppP",
  "#g#g#g#h##CC#pPpppp",
  "#hghgh#h##C#ppppp##",
  ".#hhghg#..#pppppp#.",
  "..#####...#pppppp#.",
  ".........#hggghh#..",
  ".........#gggggh#..",
  "........#Ggggggh#..",
  "........#gg#gg#h#..",
  "........#########..",
];
const colossus = half.map((row) => row + [...row].reverse().join(""));
for (const [x, y, mark] of [
  [15, 1, "hhr"],
  [16, 2, "rR"],
  [16, 3, "ar#"],
  [17, 4, "a#r"],
  [18, 5, "r"],
  [23, 10, "rrR"],
  [24, 11, "Rr"],
  [23, 12, "rR"],
  [21, 13, "##r"],
  [21, 14, "R#"],
  [22, 15, "r"],
  [22, 16, "rr"],
  [22, 17, "R"],
  [6, 10, "#ah"],
  [5, 11, "ah"],
  [30, 19, "##Cwc"],
  [30, 20, "C#Ccc"],
  [31, 21, "##CC"],
  [29, 22, "#C#C"],
  [28, 23, "#C#"],
  [27, 24, "#C#"],
  [26, 25, "#c#"],
  [27, 26, "#C#"],
  [28, 27, "##"],
  [18, 25, "#ccc#"],
  [18, 26, "#CeC#"],
  [18, 27, "#CCC#"],
] as const)
  colossus[y] = colossus[y].slice(0, x) + mark + colossus[y].slice(x + mark.length);

// Lift both fists before a heavy step. Each gauntlet is drawn over the
// existing shoulder. Clear the lowered arms so the silhouette reads at 1x.
const fists = [
  ".######",
  "#GG#GGg#",
  "#Gg#ggg#",
  "#gg#ggg#h#",
  "#hghghghh#",
  ".#hhhhh#h#",
  ".######C##",
  "#cwcCccCc#",
  "#C#cc#CC#",
  "#cCCccC#",
  ".######",
  ".#rTRr#",
  "..#RTTr#",
  "...#TrR#",
  "....#Rr#",
  ".....##",
];
export const raised = colossus.map((row, y) => {
  const hand = fists[y - 8];
  if (hand) {
    const edge = hand.padEnd(Math.max(8, hand.length), ".");
    return edge + row.slice(edge.length, -edge.length) + [...edge].reverse().join("");
  }
  if (y >= 24 && y <= 31) return "........" + row.slice(8, -8) + "........";
  return row;
});

// Bent knees, fists scraping the ground, and crossed-out eyes while
// the Colossus is vulnerable. Keep the two boots on their usual baseline.
export const dazed = [...colossus.slice(0, 29), ...colossus.slice(34)];
dazed[6] = "....#RRTRt#hg#e##e##e##e#gh#tRTRR#....";
dazed[7] = "...#TRRrtT#hg##ee####ee##gh#TtrRRT#...";
dazed[8] = "..#TTRrrr#hhg#e##e##e##e#ghh#rrrRTT#..";
dazed[29] = ".#hhghg##gg#gg#h#....#h#gg#gg##ghghh#.";
dazed[30] = "..#####.#########....#########.#####..";

export const undead = [walker, runner, brute, armored, ravager, lasher, bloater, colossus];
export const colors = [
  ["#93ad55", "#bcce6c", "#466349", "#54435b", "#935060"],
  ["#98bf69", "#d0ef83", "#466349", "#bd2a1e", "#ff8025"],
  ["#779e4c", "#b3cf5c", "#3c5936", "#543366", "#b76ec4"],
  ["#83b070", "#a9cf81", "#435640", "#3f5570", "#7aacc5"],
  ["#c66274", "#f89d84", "#58305b", "#9d1c34", "#ff5729"],
  ["#c18ae9", "#f1b3ef", "#63449f", "#9a247d", "#ff60aa"],
  ["#a6bc30", "#def539", "#59813c", "#722a34", "#c43043"],
  ["#969260", "#cdc875", "#515041", "#a12339", "#ff7842"],
];
