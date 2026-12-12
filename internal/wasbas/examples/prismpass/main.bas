' Prism Pass   /   rotating alpha masks, substeps and contact feedback
Screen 800,450
SetFPS 60
Dim bumpFX As Integer=Bfxr("hurt")
SynthPatch 1,"pluck"
SynthEffect 1,"delay",0.3,145
Dim rim As Integer = MakeGate()
Dim pilot As New Sprite2D(Glider(),190,231)
Dim ring(3) As Sprite2D
Dim hit(3) As Boolean
Dim trail(49), sparkX(65), sparkY(65), vx(65), vy(65), life(65) As Double
Dim t,dt,dy,aim As Double
Dim i,s,lap,passed,bumps As Integer
Dim debug,manual,touching As Boolean
Dim cyan As Integer = Halo(&H14CDEF)
Dim pink As Integer = Halo(&HFF2489)
pilot.Zoom(1.48)
For i=0 To 3
    ring(i) = New Sprite2D(rim,365+i*274,245+Sin(i*3.6+1)*83)
    ring(i).Zoom(1.15)
    ring(i).Angle = i*75
Next
For i=0 To 49
    trail(i)=231
Next

Do
    dt=Min(0.05,DeltaTime())
    If KeyHit(KEY_SPACE) Then debug=Not debug
    If KeyHit(KEY_A) Then manual=False
    If KeyDown(KEY_UP) OrElse KeyDown(KEY_DOWN) Then manual=True
    If MouseDown(1) Then manual=True
    For i=49 To 1 Step -1
        trail(i)=trail(i-1)
    Next
    trail(0)=pilot.Y
    ' Four short steps prevent thin features passing each other between flips.
    For s=1 To 4
        Dim stepTime As Double=dt/4
        t+=stepTime
        dy=pilot.Y
        If manual Then
            If MouseDown(1) Then pilot.Y+=(MouseY()-pilot.Y)*stepTime*12
            If KeyDown(KEY_UP) Then pilot.Y-=stepTime*315
            If KeyDown(KEY_DOWN) Then pilot.Y+=stepTime*315
        Else
            pilot.Y=220+Sin(t*2.15)*104+Cos(t*4.2)*21
        End If
        pilot.Y=Max(55.0,Min(397.0,pilot.Y))
        aim=Max(-30.0,Min(30.0,(pilot.Y-dy)*21))
        pilot.Angle+=(aim-pilot.Angle)*stepTime*9
        pilot.Update(stepTime)
        For i=0 To 3
            ring(i).X-=stepTime*182
            ring(i).Turn((37+i*12)*stepTime)
            ring(i).Update(stepTime)
            If ring(i).X < -116 Then
                lap+=1
                ring(i).X+=1096
                ring(i).Y=226+Sin(lap*1.89)*115
                If Not hit(i) Then
                    passed+=1
                    SynthNote 1,67+2*i,140,0.51
                End If
                hit(i)=False
            End If
            If Not hit(i) AndAlso Abs(ring(i).X-pilot.X)<138 Then
                If pilot.Hits(ring(i)) Then
                    hit(i)=True
                    bumps+=1
                    PlaySound bumpFX,0.45,-0.36,0.87+i*0.14
                    pilot.Bump(0.45,0.42)
                    ring(i).Bump(0.28,0.5)
                    Burst(pilot.X+12,pilot.Y)
                End If
            End If
        Next
    Next
    Skyline()
    SetBlend 1
    SetAlpha 0.62
    For i=0 To 49
        SetAlpha 1.0*(50-i)/75
        DrawSprite cyan,155-i*4,trail(i),0,1.3-i*0.02
    Next
    SetBlend 0
    SetAlpha 1
    For i=0 To 48
        Line 157-i*4,trail(i),153-i*4,trail(i+1),&HB6FFF9
        Line 157-i*4,trail(i)+6,153-i*4,trail(i+1)+7,&H42AFEA
    Next
    touching=False
    For i=0 To 3
        If ring(i).X<920 Then
            SetBlend 1
            DrawSprite pink,ring(i).X,ring(i).Y,0,4.7
            SetBlend 0
            If hit(i) Then SetAlpha 0.37
            ring(i).Draw()
            SetAlpha 1
            If debug Then Outline(ring(i),&HFF67AF)
            If pilot.Overlaps(ring(i)) AndAlso Not hit(i) Then touching=True
        End If
    Next
    pilot.Draw()
    If debug Then Outline(pilot,&H8FFFE7)
    SetBlend 1
    DrawSprite cyan,150,pilot.Y,0,1.8
    For i=0 To 65
        If life(i)>0 Then
            life(i)-=dt
            sparkX(i)+=vx(i)*dt
            sparkY(i)+=vy(i)*dt
            vy(i)+=410*dt
            Line sparkX(i),sparkY(i),sparkX(i)-vx(i)*0.043,sparkY(i)-vy(i)*0.043,&HFFCE63
        End If
    Next
    SetBlend 0
    ' The distance scale is also a visual reference for motion.
    For i=0 To 79
        Rect 5+i*10,445-(i Mod 2)*3,1,5+(i Mod 2)*3,&H5273AE
    Next
    Rect 0,0,800,48,&H080C20
    TextSize 19
    DrawText 20,12,"PRISM  /  PASS",&H7CFFF6
    TextSize 13
    DrawText 290,16,"CLEAN   " & passed,&H83FDC8
    DrawText 445,16,"CONTACTS   " & bumps,&HFF78B3
    If touching Then DrawText 633,16,"MASK CLEAR",&HFFEB8A
    Rect 0,407,800,33,&H080C20
    TextSize 12
    DrawText 19,416,"DRAG OR ARROWS   /   A  AUTOPILOT   /   SPACE  SHOW HULLS",&HBDC7ED
    If manual Then
        DrawText 719,416,"PILOT",&H7CFFF6
    Else
        DrawText 719,416,"AUTO",&HFFDB6B
    End If
    Flip
Loop Until KeyHit(KEY_ESCAPE)

Sub Burst(x As Double,y As Double)
    Dim k As Integer
    For k=0 To 65
        sparkX(k)=x
        sparkY(k)=y
        vx(k)=Cos(k*2.4)*(90+k*5)-100
        vy(k)=Sin(k*2.4)*(90+k*5)
        life(k)=0.32+(k Mod 7)*0.058
    Next
End Sub

Sub Outline(p As Sprite2D,col As Integer)
    Dim k As Integer
    For k=0 To 3
        Line p.CornerX(k),p.CornerY(k),p.CornerX((k+1) Mod 4),p.CornerY((k+1) Mod 4),col
    Next
End Sub

Sub Skyline()
    Cls &H080A22
    Dim k,j As Integer
    For k=0 To 142
        Rect 0,48+k*2,800,2,MixCol(&H0B0B2D,&H822460,k/142)
    Next
    For k=0 To 98
        PSet k*103 Mod 800,54+(k*71 Mod 171),&HCA9DDB
    Next
    SetBlend 1
    DrawSprite pink,560,188,0,10
    SetBlend 0
    For k=-84 To 84
        Dim h As Double=Sqr(7056-k*k)
        If k<0 OrElse (k Mod 12)>k/12 Then Rect 560-h,189+k,2*h,1.4,MixCol(&HFFDB82,&HFF3288,(k+84)/168)
    Next
    For j=0 To 2
        For k=0 To 42
            Dim x As Double=k*22-(t*(16+24*j)-Int(t*(16+24*j)/88)*88)
            Dim y As Double=304-j*4-(25+38*j)*(0.5+0.5*Cos(k*2.7+j*7))
            Rect x,y,20,338-y,MixCol(&H431557,&H0B0B27,j/2)
            Rect x,y,20,2,&HA03996
            Rect x+6,y-9,6,9,&H221135
            If j=2 Then
                Dim n As Integer
                For n=0 To 5
                    If y+n*9<320 Then Rect x+4,y+6+n*9,8,2,&H255178
                Next
            End If
        Next
    Next
    Rect 0,334,800,74,&H100C2D
    For k=-20 To 20
        Line 400+k*24,334,400+k*78,412,&H373068
    Next
    For k=0 To 10
        Dim z As Double=k+(t*3-Int(t*3))
        Line 0,334+z*z*0.69,800,334+z*z*0.69,&H714594
    Next
    Rect 0,334,800,2,&HEA4BA4
End Sub

Function MakeGate() As Integer
    Dim id As Integer=CreateImage(144,144)
    Dim x,y,c As Integer
    For y=0 To 143
        For x=0 To 143
            Dim u As Double=x-71.5
            Dim v As Double=y-71.5
            Dim r As Double=Sqr(u*u+v*v)
            If r>54 AndAlso r<71 AndAlso Abs(v)>Abs(u)*0.56 Then
                c=&HFF3181
                If r>58 AndAlso r<68 Then c=&H651C61
                If r>62 AndAlso r<65 Then c=&HFF923D
                If r<56 OrElse r>69 Then c=&HFFF1B6
                If (x+y) Mod 11<2 Then c=&HFF6799
                SetPixel id,x,y,c
            End If
        Next
    Next
    Return id
End Function

Function Glider() As Integer
    Dim id As Integer=CreateImage(56,30)
    Dim x,y,c As Integer
    For y=0 To 29
        For x=0 To 55
            Dim d As Double=Abs(y-14.5)
            c=-1
            If x>=3 AndAlso x<45-d*2.65 AndAlso d<3+x*0.34 Then c=&H3374B0
            If x>4 AndAlso x<40-d*2.45 AndAlso d<14-x*0.22 Then c=&H6DDCF6
            If x<20 AndAlso d<15-x*0.8 Then c=&H284674
            If x<8 AndAlso d>6 AndAlso d<11 Then c=&H00F3ED
            If x>8 AndAlso x<55 AndAlso d<6.2-x*0.1 Then c=&HD9FEFF
            If x>17 AndAlso (x-29)*(x-29)+d*d*13<82 Then c=&H08789B
            If x>=7 AndAlso x<19 AndAlso d<2 Then c=&HFF7A20
            If c>=0 Then SetPixel id,x,y,c
        Next
    Next
    Return id
End Function

Function MixCol(c1 As Integer, c2 As Integer, t As Double) As Integer
    Dim s As Double = 1-t
    Return RGB(CInt((c1 \ 65536)*s + (c2 \ 65536)*t), CInt(((c1 \ 256) Mod 256)*s + ((c2 \ 256) Mod 256)*t), CInt((c1 Mod 256)*s + (c2 Mod 256)*t))
End Function

Function Halo(col As Integer) As Integer
    Dim id As Integer = CreateImage(64,64)
    Dim x, y As Integer
    For y = 0 To 63
        For x = 0 To 63
            Dim k As Double = 1 - Sqr((x-31.5)*(x-31.5)+(y-31.5)*(y-31.5))/32
            If k>0 Then SetPixel id,x,y,MixCol(0,col,k*k*k)
        Next
    Next
    Return id
End Function
