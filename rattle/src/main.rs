// OpenExplora's shared Rattle Rust-dialect / rustc kernel.
// The wire format uses one uppercase ASCII letter per integer, A = 0.
// Command, capacity, box item limit, list length, optional explicit list.
// Mode 0 searches set partitions; mode 1 evaluates by exact subset cover.
fn first_fit(a: &[usize; 9], n: usize, cap: usize, k: usize) -> usize {
    let mut free = [0usize; 9];
    let mut count = [0usize; 9];
    let mut bins = 0;
    let mut i = 0;
    while i < n {
        let mut j = 0;
        while j < bins && (free[j] < a[i] || count[j] == k) {
            j += 1;
        }
        if j == bins {
            free[j] = cap;
            bins += 1;
        }
        free[j] -= a[i];
        count[j] += 1;
        i += 1;
    }
    bins
}

struct Search {
    a: [usize; 9],
    n: usize,
    cap: usize,
    k: usize,
    fill: [usize; 9],
    used: [usize; 9],
    best: usize,
}
impl Search {
    // Only open a new box after trying every feasible previous box.
    fn visit(&mut self, i: usize, bins: usize) {
        if bins >= self.best {
            return;
        }
        if i == self.n {
            self.best = bins;
            return;
        }
        let w = self.a[i];
        let mut b = 0;
        while b <= bins {
            if self.fill[b] + w <= self.cap && self.used[b] < self.k {
                self.fill[b] += w;
                self.used[b] += 1;
                self.visit(i + 1, if b == bins { bins + 1 } else { bins });
                self.fill[b] -= w;
                self.used[b] -= 1;
            }
            b += 1;
        }
    }
}

// Independent recurrence: choose the subset sharing a box with the
// lowest-numbered remaining item. Cache subset feasibility incrementally.
fn cover(a: &[usize; 9], n: usize, cap: usize, k: usize) -> usize {
    let mut sums = [0usize; 512];
    let mut sizes = [0usize; 512];
    let mut costs = [0usize; 512];
    let mut mask = 1usize;
    while mask < (1usize << n) {
        let rest = mask & (mask - 1);
        let mut ix = 0usize;
        while ((mask >> ix) & 1) == 0 {
            ix += 1;
        }
        sums[mask] = sums[rest] + a[ix];
        sizes[mask] = sizes[rest] + 1;
        let mut best = 1 + costs[rest];
        let mut part = rest;
        while part > 0 {
            let picked = part | (mask ^ rest);
            if sums[picked] <= cap && sizes[picked] <= k {
                let alt = costs[rest ^ part] + 1;
                if alt < best {
                    best = alt;
                }
            }
            part = (part - 1) & rest;
        }
        costs[mask] = best;
        mask += 1;
    }
    costs[(1usize << n) - 1]
}

fn main() {
    let mut args = std::env::args();
    let _ = args.next();
    let raw = args.next().unwrap();
    let bytes = raw.as_bytes();
    assert!(bytes.len() >= 4 && bytes.len() <= 13);
    let mut data = [0usize; 13];
    let mut j = 0;
    while j < bytes.len() {
        assert!(bytes[j] >= 65 && bytes[j] <= 77);
        data[j] = (bytes[j] - 65) as usize;
        j += 1;
    }
    let mode = data[0];
    let cap = data[1];
    let k = data[2];
    let n = data[3];
    let explicit = bytes.len() > 4;
    assert!(mode <= 1 && cap > 0 && k > 0 && k <= 10 && n > 0 && n <= 9);
    assert!((explicit && bytes.len() == n + 4) || (!explicit && n <= 7));
    let mut a = [0usize; 9];
    let mut i = 0;
    while i < n {
        a[i] = if explicit { data[i + 4] } else { cap };
        assert!(a[i] > 0 && a[i] <= cap && (i == 0 || a[i - 1] >= a[i]));
        i += 1;
    }
    let mut cases = 0usize;
    let mut hits = 0usize;
    loop {
        let baseline = first_fit(&a, n, cap, k);
        let optimum = if mode == 0 {
            let mut search = Search {
                a,
                n,
                cap,
                k,
                fill: [0; 9],
                used: [0; 9],
                best: n,
            };
            search.visit(0, 0);
            search.best
        } else {
            cover(&a, n, cap, k)
        };
        cases += 1;
        if baseline > optimum {
            hits += 1;
        }
        if baseline > optimum || explicit {
            let mut code = 0u64;
            let mut pos = 0;
            while pos < n {
                code = code * 16 + a[pos] as u64;
                pos += 1;
            }
            println!("{} {} {}", code, baseline, optimum);
        }
        if explicit {
            break;
        }
        let mut pos = n;
        while pos > 0 && a[pos - 1] == 1 {
            pos -= 1;
        }
        if pos == 0 {
            break;
        }
        let value = a[pos - 1] - 1;
        pos -= 1;
        while pos < n {
            a[pos] = value;
            pos += 1;
        }
    }
    println!("{} {}", cases, hits);
}
