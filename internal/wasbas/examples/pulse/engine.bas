' PULSE 128 / 8,192 independent quadratic maps with 128 iterations per bank.
' This module has no renderer. Each value controls one point on a filament.
Public Dim field(8191) As Single
Public Dim kernelMs As Integer
Public Dim banks As Integer = 1

Sub Integrate(seed As Double, bias As Single, keep As Single)
    Dim cell(8191) As Single
    Dim i, pass As Integer
    For i = 0 To 8191
        cell(i) = CSng((i - 4096) * 0.00041 + seed)
    Next
    ' Release emits f32x4.mul and f32x4.sub here. Keep this inner traversal
    ' free of calls, side effects and dependencies between adjacent points.
    For pass = 1 To 128
        For i = 0 To 8191
            cell(i) = cell(i) * cell(i) - bias
        Next
    Next
    For i = 0 To 8191
        field(i) = field(i) * keep + cell(i)
    Next
End Sub

Public Sub Solve(t As Double, energy As Double)
    Dim bank, stamp As Integer
    Dim seed As Double = 0.015 * Sin(t * 0.3)
    ' Stay inside the invariant interval for x^2 - c. Vary c with the bass.
    Dim bias As Single = CSng(1.72 + 0.25 * energy)
    stamp = Millisecs()
    Integrate seed, bias, CSng(0)
    ' Stress mode supersamples the seed interval before projecting it.
    For bank = 2 To banks
        Integrate seed + 0.00005 * bank, bias, CSng(1)
    Next
    kernelMs = Millisecs() - stamp
End Sub
