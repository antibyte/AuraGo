'$DIALECT: QB
' qbc_maze_solver: a breadth-first search through a maze from DATA strings with an array queue, the path rebuilt from parent directions, then SCREEN 13 shows walls, distance shades and the path
DEFINT A-Z
CONST W = 9, H = 7
DIM wall(W - 1, H - 1), dist(W - 1, H - 1), par(W - 1, H - 1)
DIM qx(W * H), qy(W * H), dx(3), dy(3)
FOR d = 0 TO 3: READ dx(d), dy(d): NEXT d
cells = 0
FOR y = 0 TO H - 1
    READ row$
    FOR x = 0 TO W - 1
        ch$ = MID$(row$, x + 1, 1)
        dist(x, y) = -1
        IF ch$ = "#" THEN wall(x, y) = 1 ELSE cells = cells + 1
        IF ch$ = "S" THEN sx = x: sy = y
        IF ch$ = "E" THEN ex = x: ey = y
    NEXT x
NEXT y
head = 0: tail = 1
qx(0) = sx: qy(0) = sy: dist(sx, sy) = 0
DO WHILE head < tail
    x = qx(head): y = qy(head): head = head + 1
    FOR d = 0 TO 3
        nx = x + dx(d): ny = y + dy(d)
        IF wall(nx, ny) = 0 AND dist(nx, ny) < 0 THEN
            dist(nx, ny) = dist(x, y) + 1: par(nx, ny) = d
            qx(tail) = nx: qy(tail) = ny: tail = tail + 1
        END IF
    NEXT d
LOOP
path$ = "": x = ex: y = ey
DO WHILE x <> sx OR y <> sy
    d = par(x, y)
    path$ = MID$("RDLU", d + 1, 1) + path$
    x = x - dx(d): y = y - dy(d)
LOOP
PRINT "Maze" + STR$(W) + " x" + STR$(H) + ", open cells:" + STR$(cells)
PRINT "Reached:" + STR$(tail) + " cells"
PRINT "Shortest path:" + STR$(dist(ex, ey)) + " steps"
PRINT "Path: " + path$
SCREEN 13
ox = 88: oy = 44
FOR y = 0 TO H - 1
    FOR x = 0 TO W - 1
        IF wall(x, y) THEN c = 8 ELSE c = 32 + dist(x, y) * 4
        LINE (ox + x * 16, oy + y * 16)-(ox + x * 16 + 15, oy + y * 16 + 15), c, BF
    NEXT x
NEXT y
x = ex: y = ey
DO WHILE x <> sx OR y <> sy
    LINE (ox + x * 16 + 5, oy + y * 16 + 5)-(ox + x * 16 + 10, oy + y * 16 + 10), 15, BF
    d = par(x, y): x = x - dx(d): y = y - dy(d)
LOOP
CIRCLE (ox + sx * 16 + 7, oy + sy * 16 + 7), 5, 14
CIRCLE (ox + ex * 16 + 7, oy + ey * 16 + 7), 5, 12
LOCATE 2, 15: PRINT "Maze solver";
LOCATE 24, 15: PRINT "Steps:" + STR$(dist(ex, ey));
DATA 1, 0, 0, 1, -1, 0, 0, -1
DATA "#########"
DATA "#S..#...#"
DATA "#.#.#.#.#"
DATA "#.#...#.#"
DATA "#.#####.#"
DATA "#...#..E#"
DATA "#########"
