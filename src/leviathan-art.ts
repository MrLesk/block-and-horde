import { surface } from "./scenery.ts";

// The hands, face and lower jaw move independently. Keep the two front
// claws planted. One pixel here is one arena pixel, just like zombie-art.ts.
const colors: Record<string, string> = {
  "#": "#100f21",
  k: "#252039",
  d: "#263752",
  b: "#385476",
  t: "#54819b",
  m: "#79b1ba",
  l: "#abdad3",
  h: "#e5f6da",
  u: "#3e2142",
  p: "#723349",
  a: "#b3705d",
  s: "#eeb77b",
  n: "#ffdf9c",
  w: "#fff4ce",
  z: "#270d23",
  x: "#5d1331",
  r: "#9d1c3e",
  f: "#e22a41",
  R: "#ff5440",
  O: "#ff8d35",
  Y: "#ffcf43",
  W: "#fffab0",
};

const leviathan = [
  "",
  "",
  ".............................................#........#",
  ".............................................###....###",
  "............................................#####..#####",
  "............................................#l###..###l#",
  "............................................#lt######tl#",
  "............................................#ltt####ttl#",
  "........##.................................#tltt####ttlt#.................................##",
  "......##ml#..##.............#..............#tlttt##tttlt#..............#.............##..#lm##",
  "......#hm#..#hl#............###...........##lttttttttttl##...........###............#lh#..#mh#",
  "......#lm#.#ttm#............#####........#######tddt#######........#####............#ml##.#ml#",
  "....###lt#mtbm#.............##l####....###############p######....####l##.............#ml###tl###",
  "....#hmmt#dtmt#.....##.......#tll###########lltdddddtufrx##########llt#.......##.....#tmtl#tmmh#",
  "....#ltmlmbtt#......#w#......#dttll####dtlhhhlllttttbxRfpnp######llttd#......#w#......#ttmmlmtl#",
  ".....#ttttrbt#..###.#wn#.....###ttt##dthhhllllblltttxrfRrfathtd##ttttd#.....#nw#.###..#tbbtttt#",
  ".....#btbtfmt###hm#.#wws#....#p#t##dthhllmmmbbbbbmmuxRrrrflllhhtd##tt##....#sww#.#mh###tmmtbtb#",
  "......#dbtxmmtmlt##.#nwwn##..#a##ddthllmmmbbbbbbbbbprRrfabmmmllmtda#t##..##nwwn#.##tlmtmmmtbd#",
  "......#dbtttmltt######n#nwwwspspdthhllbbmmbbbbbbbbbbaprfxkmmmmllh#wdd##swwwn#n######ttlmtttbd#",
  ".......#bdtmtbb##dh###sn#snwwaas#hlllbdlmbbbbmmbbbbtbrraxbbmlmml#ns#nnwwwns#ns###hd##bbtmtdb#",
  ".......#bdbbb##.#dmhh##a#asnwwwns##mmblmmbbmmmmmmtbmtuxrmbbmmlmm#pasnwwwnsa#a##hhmd#.##bbbdb#",
  "........#trmt#..#ddmmh#pa#assnnnsp#mmlmmbmmmmlmbmtmmbtxpmmmbmml#t#xsnnnssa#ap#hmmdd#..#tmrt#",
  "........#tfrb#...#dbmmh#k##ppaass#bllmmmmmmllmmmbbdbmbbllmmmmm#kbb#ssaapp##k#hmmbd#...#brft#",
  ".........#rRxt#..#ddmmmmh##uu##kkhhhllmtttmmmmttmbbmttmmmmtttmbdhhhkk##uu##hmmmmdd#..#txRr#",
  ".........#mbrtt#.#dddmmm###btmlbbtttttlldmmttttttttttttttmmdlltttttbbdbt####mmmddd#.#ttrbm#",
  "..........#mbRt#..dddbm##dt#mld#tbbbttttlddmttttttttttttmddlttttbbbt#dd#btd##mbddd..#tRbm#",
  "..........#ttrtm#.ddddb##ttmm###xxttbbtttdldmttttttttttmdldtttbbttxx###bmtt##bdddd.#mtrtt#",
  "...........#btmlb##ddd##dt####xRRxxxttbtttdttmmmttttmmmttdtttbttxxxRRxbd##td##ddd##blmtb#",
  "....##......#btmlb#ddd##d#rO##xxYfRxxxtbbttttttttttttttttttbbtxxxRfYxxk#Or#d##ddd#blmtb#......##",
  ".....#####...#btmm##dd##d#YWY#xxYYffRxxxtbbttttttttttttttbbtxxxRffYYxx#YWY#d##dd##mmtb#...#####",
  "......#dm####.#tbml#d##dd#YOr##xxYWWffRxxxtb#bmmmttmmmb#btxxxRffWWYxx##rOY#dd##d#lmbt#.####md#",
  ".......#dmm####btmt#####dkxx#t#xxYYWWWffRxxxt#bmlttlmb#txxxRffWWWYYxx#t#xxkd#####tmtb####mmd#",
  ".......#ddmmm###bbbtbtb##bkkbt#xxxYYYWWYYRR##ktmmttmmtk##RRYYWWYYYxxx#tbkkb##btbtbbb###mmmdd#",
  "........#ddmmmm##dbdblrRx##dmmt#xxRRYYYYYR##dtk#tbbt#ktd##RYYYYYRRxx#tmmd##xRrlbdbd##mmmmdd#",
  ".........#####mm#dttt#YWYx#kldt##xxxxRRRxxkbtb##bbbb##btbkx#xRRxxxx##tdlk#xYWY#tttd#mm#####",
  "........##lllt##kdb###YOk##dtlt###xxxxx#kkttb###bttb###bttkkxxxxxx###tltd##kOY###bdk##tlll##",
  ".......#wllmmmtbbk##dd###kt#tltt######kk##mmmdkbmttmbkdmmm#rkk######ttltttk###dd##kbbtmmmllw#",
  "......#wllmttbdkk##dtttbbbbkttlbmmmmmmmbtt################trbrmmmmmmbltttbbbbtttd##kkdbttmllw#",
  "......#lmttbd#####dtttbbbbbtbbmlbbmmmbb######rrr####rrr####rxbbmmmbblmmbtbbbbbtttd#####dbttml#",
  "......#mtb#####x#dttbbbbbbtbmllmmmbbb####rrrrr########rrrrrxrp#bbbrmmllmbtbbbbbbttd#x#####btm#",
  "......#bb#####x###dddbbbbbbllmmmmm###rrrr#####aaaaaaaa#####rxrr##prmmmmllbbbbbbddd###x#####bb#",
  "......b#############tdbbttmlmmmhm##rr####aaaaa#nnaann#aaaaarxr#rrrrmhmmmlmttbrdt#############b",
  ".........####xx####t#dttttprmdhm##rr#aaaa#nnna#nnaann#annn#xaxa#rx##mhdmmlttppd#t####xx####",
  ".........#####a##aatddttttrfph#######wnna#nnna#wnaanw#annn#annw#######hddlttrtddtaa##a#####",
  "..........###a#snst#dttttmbrm##nswwns#nna#wnna#wn##nw#annw#ann#snwwsn##mdlmxtttd#tsns#a###",
  "...........###awst##dtttdlpmm##swwwns#wn##wnna##n##n##annw##nw#snwwws##mmdldtttd##tswa###",
  "...........##awsar##tttdmlmmk##nwwwns##n#z#wn##########nw#z#n##snwwwn##kmmlmdttt##raswa##",
  "..........###nsapr###d#dlmmk#r#nwwwns#####nwn##########nw######snwwwn#r#kmmld#d###rpasn###",
  "..........##nsa#xr##w##dlmmk#rrswwwns#z###p#n##########n#####z#snswnsrr#kmmld##w##rx#asn##",
  ".........###sa#rrrR#wn#mmmk####snwwna###########xxxx###########anna#s####kmmm#nw#Rrrr#as###",
  ".........###a#xfRrrxwsn#mm##aaaanswn#########xxrrrrrrxx#########na#naaaa##mm#nswxrrRfx#a###",
  "........####xRrfx#aannsn#tt#wna#nswn########xrffRRRRffrx########n##n#anw####nsnnaa#xfrRx####",
  "........####rr##nswwwasa##b#wna#aswn#######xrfROOrrOORfrx#######n##a#anw####asawwwsn##rr####",
  ".......######aawwwnannsa#b##wna##awn#######xrROYffffYORrx#######n####anw####asnnanwwwaa######",
  ".......###x#nwwwsa#x#nas#l###wn##anw######xxfOYOfRRfOYOfxx######w####nw###l#san#x#aswwwn#x###",
  "......######wna##rr###na#l#r#wn#z#nw#x####xrfROfROORfORfrx####x#w##z#nw#r#l#an###rr##anw######",
  "......##hlp#a#xrrrfml###l##r#wn#z##n#x####xrfRfROWWORfRfrx####x#n##z#nw#r##l#axpmfrrrx#a#mlh##",
  ".....#hlmprrbbdbbbtmt#dml##rr#n#rx###x####xrRfROWYYWORfRrx####x###xr#n#rr##l#drrmtbbbdbbbttmlh#",
  "....#ltmtxxd##d#d#ttbb#t###rr##zz#w#xxx####xfROYOYYOYORfx####xxx#w#zz##rr####abxtt#d#d##dbbtmtl#",
  "...#lmttbrkrttbdbbbdddb##b##r##z#wn#xxx####xrfROORROORfrx####xxx#nw#z##r##b##rdrdbbbdbttdkdbttml#",
  "...#mtbdbpttrmttdttbbbd#mbb###n##wns#xxx####xrRRffffRRrx####xxx#snw##n###bbm#drxbttdttmmttdbdbtm#",
  "..#tbddbtmtltmtbdmlmtbbd#mb#wwn#nwws#xxx######xrrrrrrx######xxx#swwn#nww#bm#dbbtmlmdbtmtltmtbddbt#",
  "..#dbktmmmtmbttbkttttbdb#mb#wnn#nwws#rxxx###rrr######rrr###xxxr#swwn#nnw#bm#bdbttttkbttbmtmmmtkbd#",
  "..##kttmtbkdbdbbdktbbbdb##m#aaasnwwn#rxxxxrrrffrrrrrrffrrrxxxxr#nwwnsaaa#m##bdbbbtkdbbdbdkbtmttk##",
  "..#btdmbb#bt#bttbd##bttd##b###asnwwn#rrxrrrfRRRRxffxRRRRfrrrxrr#nwwns####b##dttb##dbxtb#tb#bbmdtb#",
  ".#tmmdtb#tmm#tmmtbdb#tlbb#bb##xanwwn###fff##fffffxxfffff##fff###nwwna###bb#bblt#bdbrxmt#mmt#btdmmt#",
  ".#tmlbb#thlm#tmlmbdb#tmtb#tdm#rpswws##n#R##n#ffffxxffff#n##R#n##swwsa##mdt#btmt#bdxrpmt#mlht#bblmt#",
  ".#tmmbd#tmlt#tmtbbbd#d#b##asbm#rsnn##wn#f#wn#ffffffffff#nw#f#nw##nnsp#mbsa##b#d#dbpbtmt#tlmt#dbmmt#",
  ".#dbbd#btttb#dbbbbd#d##b##asnnbxaaa#wnna#wnn#fff####fff#nnw#annw#aaaabnnsa##b##d#dbbbbd#btttb#dbbd#",
  ".#d###kdbbbd##dddd##b#a##f#asnnn####wnna#wnna####nn####annw#annw####nnnsa#f##a#b##dddd##dbbbdk###d#",
  ".#psn#kdddd#kwssap#dns##fRr#paanwaa#aaa#wnnna###wnnw###annnw#aaa#aawnaap#rRf##snd#passwk#ddddk#nsp#",
  "#anw##kaspa#nwwws#dns#x#rr#xrxpaawn####rwnnn#ww#waaw#ww#nnnw#####nwaapxrx#rr#x#snd#swwwn#apsak##wna#",
  "#nw#.#anwn##nwns###n#x#xpprRfrrxpaan###praaa#wn#waaw#nw#aaaa####naapxrrfRrppx#x#n###snwn##nwna#.#wn#",
  "#n#..#nwn#.#wns########upxrpuxrrxpamm##bp####aa#aaaa#aa########mmapxrrxuprxpu########snw#.#nwn#..#n#",
  "##..#nws#.#wns###########xx#####bbtllmmbrmbb#r###############mmlltbb#####xx###########snw#.#swn#..##",
  "....#ns#..#ns#..###########xx#####btmllbbmmt#xr#########mmmmmllmtb#####xx###########..#sn#..#sn#",
  "....#n#...#s#...#############x#####btbmlllmtmmrmmmmmmmmmmmlllmbtb#####x#############...#s#...#n#",
  "....##....##..........###############ttbbmmmmmxmmmmmmmmmmmmbbtt###############..........##....##",
  "................................#######ttbbbbbbbbbbbbbbbbbbtt#######",
  "....................................############################",
  ".......................................######################",
  "",
];

export function leviathanFrames() {
  const pulse: Record<string, string> = { r: "f", f: "R", R: "O", O: "Y", Y: "W" };
  return Array.from({ length: 8 }, (_, i) => {
    const c = surface(100, 84);
    const lift = [0, 1, 2, 2, 2, 1, 0, 0][i];
    for (const [y, row] of leviathan.entries()) {
      for (let x = 0; x < row.length; x++) {
        const color = row[x];
        if (color === ".") continue;
        const side = Math.min(x, 99 - x);
        const throat = side >= 41 && y >= 49 && y <= 61;
        const hand = side <= 18 && y < 28;
        const dy = hand ? (x < 50 ? i % 4 : (i + 2) % 4) : lift;
        const height = hand ? 28 : side < 25 ? 51 : 63;
        c.fillStyle = colors[throat && i % 4 < 2 ? (pulse[color] ?? color) : color];
        // Extend the last moving row to the stationary part of the neck.
        c.fillRect(x, y + 2 - (y < height ? dy : 0), 1, 1 + (y === height - 1 ? dy : 0));
      }
    }
    return c.canvas;
  });
}
