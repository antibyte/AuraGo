// Pure kernels shared by the authoritative host and per-player prediction.
// Keep the browser fallback in sync for WebViews where WebAssembly is disabled.
#[no_mangle]
pub extern "C" fn stride(height: f64, prone: bool, sprint: bool, diagonal: bool) -> f64 {
    let speed = if prone {
        1.85
    } else if height < 1.5 {
        3.0
    } else if sprint {
        8.6
    } else {
        5.8
    };
    if diagonal {
        speed / std::f64::consts::SQRT_2
    } else {
        speed
    }
}

// Intersect the body column in local coordinates. The head and bending
// medics have their own hit zones. Infinity means there is no intersection.
#[allow(clippy::too_many_arguments)]
#[no_mangle]
pub extern "C" fn body_entry(
    forward: f64,
    origin: f64,
    side: f64,
    top: f64,
    u: f64,
    v: f64,
    radius: f64,
    height: f64,
) -> f64 {
    let length = u * u + v * v;
    let dot = side * u + top * v;
    let d = dot * dot - length * (side * side + top * top - radius * radius);
    if d < 0. {
        return f64::INFINITY;
    }
    let mut lo = f64::NEG_INFINITY;
    let mut hi = f64::INFINITY;
    if length != 0. {
        lo = (dot - d.sqrt()) / length;
        hi = (dot + d.sqrt()) / length;
    }
    if forward.abs() > 1e-8 {
        let start = origin / forward;
        let end = (origin + height) / forward;
        lo = lo.max(start.min(end));
        hi = hi.min(start.max(end));
    } else if -origin < 0. || -origin > height {
        return f64::INFINITY;
    }
    if hi > 0. && lo <= hi {
        lo.max(0.)
    } else {
        f64::INFINITY
    }
}
