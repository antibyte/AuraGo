' mips.bas - pre-filtered mip levels of the height map and the colour map
' Level L is (256 / 2^L) cells square; every cell is the 2 x 2 average of the level below.
' The levels are stored behind the map in hgt and cmap (level 0 at offset 0), so far
' samples can read a coarse level and a sample that slides over the land changes
' smoothly instead of jumping from cell to cell.
Import terrain
Import colours

Public Dim mipOff(5) As Integer

' Avg2 is the per-channel floor of the mean of two packed colours (the low
' bit of every channel is split off first, so no channel borrows from its neighbour).
Function Avg2(a As Integer, b As Integer) As Integer
    Return (a And b) + (((a Xor b) And &HFEFEFE) \ 2)
End Function

' MipBuild averages levels 1 to 4 down from the map.
Public Sub MipBuild()
    Dim l, n, x, y, s, d, a, b As Integer
    mipOff(0) = 0
    mipOff(1) = 65536
    mipOff(2) = 81920
    mipOff(3) = 86016
    mipOff(4) = 87040
    n = 128
    For l = 1 To 4
        For y = 0 To n - 1
            d = mipOff(l) + y * n
            s = mipOff(l - 1) + y * n * 4
            For x = 0 To n - 1
                a = s + x * 2
                b = a + n * 2
                hgt(d + x) = (hgt(a) + hgt(a + 1) + hgt(b) + hgt(b + 1) + 2) \ 4
                cmap(d + x) = Avg2(Avg2(cmap(a), cmap(a + 1)), Avg2(cmap(b), cmap(b + 1)))
            Next
        Next
        n = n \ 2
    Next
End Sub
