' mips.bas - pre-filtered mip levels of the height map and the colour map
' Level L is (256 / 2^L) cells square; every cell is the 2 x 2 average of the level below.
' The levels are stored behind the map in hgt and cmap (level 0 at offset 0), so far
' samples can read a coarse level and a sample that slides over the land changes
' smoothly instead of jumping from cell to cell.
Import terrain
Import colours

Public Const MIPFIX = 4096

Public Dim mipOff(5) As Integer
Dim mipQ(5) As Integer
Dim mi0, mi1, mi2, mi3, mw0, mw1, mw2, mw3 As Integer

' MipBuild averages levels 1 to 4 down from the map. The packed colour mean of two
' values p, q is (p And q) + (((p Xor q) And &HFEFEFE) \ 2): the low bit of every
' channel is split off first, so no channel borrows from its neighbour. It is
' written out in the loop because this runs 22,000 times.
Public Sub MipBuild()
    Dim l, n, x, y, s, d, a, b, p, q, u, v As Integer
    mipOff(0) = 0
    mipOff(1) = 65536
    mipOff(2) = 81920
    mipOff(3) = 86016
    mipOff(4) = 87040
    mipQ(0) = 1
    mipQ(1) = 2
    mipQ(2) = 4
    mipQ(3) = 8
    mipQ(4) = 16
    n = 128
    For l = 1 To 4
        For y = 0 To n - 1
            d = mipOff(l) + y * n
            s = mipOff(l - 1) + y * n * 4
            a = s
            b = s + n * 2
            For x = 0 To n - 1
                hgt(d) = (hgt(a) + hgt(a + 1) + hgt(b) + hgt(b + 1) + 2) \ 4
                p = cmap(a)
                q = cmap(a + 1)
                u = (p And q) + (((p Xor q) And &HFEFEFE) \ 2)
                p = cmap(b)
                q = cmap(b + 1)
                v = (p And q) + (((p Xor q) And &HFEFEFE) \ 2)
                cmap(d) = (u And v) + (((u Xor v) And &HFEFEFE) \ 2)
                a += 2
                b += 2
                d += 1
            Next
        Next
        n = n \ 2
    Next
End Sub

' MipH is the bilinear height (times 16) on level lv at the world position
' (pxu, pyu), given in MIPFIX units of level-0 cells. It keeps the four cells and
' weights for MipColour, which blends their colours.
Public Function MipH(pxu As Integer, pyu As Integer, lv As Integer) As Integer
    Dim q, dm, mask, dI, dF, bias, ix, iy, jx, jy, fxq, fyq As Integer
    q = mipQ(lv)
    dm = 256 \ q
    mask = dm - 1
    dI = MIPFIX * q
    dF = dI \ 64
    bias = MIPFIX * (q - 1) \ 2
    iy = (pyu - bias) \ dI
    ix = ((pxu - bias) \ dI) And mask
    jx = (ix + 1) And mask
    jy = ((iy + 1) And mask) * dm
    iy = (iy And mask) * dm
    fxq = ((pxu - bias) \ dF) And 63
    fyq = ((pyu - bias) \ dF) And 63
    mw3 = fxq * fyq
    mw2 = (64 - fxq) * fyq
    mw1 = fxq * (64 - fyq)
    mw0 = (64 - fxq) * (64 - fyq)
    mi0 = mipOff(lv) + ix + iy
    mi1 = mipOff(lv) + jx + iy
    mi2 = mipOff(lv) + ix + jy
    mi3 = mipOff(lv) + jx + jy
    Return (hgt(mi0) * mw0 + hgt(mi1) * mw1 + hgt(mi2) * mw2 + hgt(mi3) * mw3) \ 256
End Function

' MipColour is the packed bilinear colour of the cells of the last MipH call.
Public Function MipColour() As Integer
    Dim c0, c1, c2, c3 As Integer
    c0 = cmap(mi0)
    c1 = cmap(mi1)
    c2 = cmap(mi2)
    c3 = cmap(mi3)
    Return (((c0 \ 65536) * mw0 + (c1 \ 65536) * mw1 + (c2 \ 65536) * mw2 + (c3 \ 65536) * mw3) \ 4096) * 65536 + ((((c0 \ 256) And 255) * mw0 + ((c1 \ 256) And 255) * mw1 + ((c2 \ 256) And 255) * mw2 + ((c3 \ 256) And 255) * mw3) \ 4096) * 256 + ((c0 And 255) * mw0 + (c1 And 255) * mw1 + (c2 And 255) * mw2 + (c3 And 255) * mw3) \ 4096
End Function
