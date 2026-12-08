<!-- Full six-way summary; npm raw results are retained outside git. See README.md. -->

2 passes pooled: results/pass1, results/pass2

| CPU, script (ms) | vanillajs | react-hooks | react-redux | effect-ui | effect-ui-react-main | effect-ui-react-npm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| create 1,000 rows | 2.1 | 9.9 | 16.1 | 9.4 | 19.4 | 25.1 |
| replace 1,000 rows | 4.5 | 16.1 | 22.2 | 12.9 | 27.8 | 33.0 |
| update every 10th row | 0.8 | 6.0 | 12.6 | 8.1 | 13.8 | 18.2 |
| select row | 0.5 | 4.9 | 7.6 | 2.9 | 8.6 | 9.2 |
| swap rows | 0.1 | 29.1 | 30.7 | 3.1 | 29.4 | 31.3 |
| remove row | 0.6 | 1.9 | 19.1 | 1.3 | 3.8 | 4.9 |
| create 10,000 rows | 21.1 | 200 | 258 | 64.9 | 166 | 192 |
| append 1,000 rows | 2.1 | 10.6 | 15.6 | 10.0 | 22.9 | 28.5 |
| clear 1,000 rows | 10.8 | 22.8 | 26.4 | 14.5 | 26.0 | 30.2 |
| **× vanillajs** (geomean) | **1.00** | **7.99** | **14.17** | **4.72** | **12.52** | **14.97** |

| CPU, total (ms) | vanillajs | react-hooks | react-redux | effect-ui | effect-ui-react-main | effect-ui-react-npm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| create 1,000 rows | 29.2 | 37.5 | 42.8 | 36.3 | 46.0 | 51.7 |
| replace 1,000 rows | 31.4 | 43.2 | 50.0 | 40.3 | 54.6 | 60.0 |
| update every 10th row | 18.2 | 25.8 | 31.4 | 27.5 | 32.6 | 38.0 |
| select row | 5.3 | 10.2 | 13.3 | 8.0 | 14.6 | 14.8 |
| swap rows | 21.4 | 141 | 139 | 25.7 | 137 | 140 |
| remove row | 17.1 | 19.4 | 37.5 | 18.1 | 21.3 | 22.3 |
| create 10,000 rows | 333 | 522 | 591 | 376 | 507 | 513 |
| append 1,000 rows | 33.4 | 42.0 | 46.7 | 41.3 | 54.0 | 59.8 |
| clear 1,000 rows | 14.4 | 26.3 | 29.0 | 18.3 | 28.9 | 33.0 |
| **× vanillajs** (geomean) | **1.00** | **1.71** | **2.07** | **1.26** | **2.01** | **2.17** |

| Memory and size | vanillajs | react-hooks | react-redux | effect-ui | effect-ui-react-main | effect-ui-react-npm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ready memory (MB) | 0.6 | 1.2 | 1.3 | 1.3 | 2.2 | 2.4 |
| memory with 1,000 rows (MB) | 1.9 | 4.4 | 8.7 | 4.2 | 8.4 | 9.6 |
| memory after create/clear ×5 (MB) | 0.6 | 2.0 | 2.1 | 1.6 | 4.0 | 4.2 |
| uncompressed size (kB) | 11.3 | 190 | 194 | 178 | 435 | 484 |
| compressed size (kB) | 2.5 | 51.4 | 52.9 | 55.5 | 123 | 136 |
| first paint (ms) † | 56.3 | 303 | 331 | 303 | 724 | 807 |

† The harness measures first paint in the same page load as size, with its server Brotli-compressing each script synchronously on request, so larger bundles also pay for compression (roughly 1.2–1.4 ms per uncompressed kB on an M1 Pro).

| Script × vanillajs per pass (consistency check) | vanillajs | react-hooks | react-redux | effect-ui | effect-ui-react-main | effect-ui-react-npm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| pass1 | 1.00 | 7.95 | 14.13 | 4.72 | 12.36 | 14.79 |
| pass2 | 1.00 | 7.91 | 14.09 | 4.74 | 12.48 | 15.03 |

### effect-ui-react-npm → effect-ui-react-main

| Metric | effect-ui-react-npm per pass | effect-ui-react-main per pass | effect-ui-react-npm | effect-ui-react-main | change | verdict |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| create 1,000 rows (script ms) | 25.1 / 25.1 | 19.5 / 19.4 | 25.1 | 19.4 | -22.5% | **better** |
| replace 1,000 rows (script ms) | 33.3 / 33.0 | 27.6 / 27.9 | 33.0 | 27.8 | -15.8% | **better** |
| update every 10th row (script ms) | 17.7 / 18.6 | 13.8 / 13.8 | 18.2 | 13.8 | -24.2% | **better** |
| select row (script ms) | 9.2 / 9.3 | 8.6 / 8.3 | 9.2 | 8.6 | -6.5% | **better** |
| swap rows (script ms) | 31.5 / 31.1 | 28.6 / 29.7 | 31.3 | 29.4 | -6.1% | **better** |
| remove row (script ms) | 4.9 / 4.9 | 3.8 / 3.8 | 4.9 | 3.8 | -22.4% | **better** |
| create 10,000 rows (script ms) | 193 / 192 | 166 / 166 | 192 | 166 | -13.6% | **better** |
| append 1,000 rows (script ms) | 28.4 / 28.6 | 23.0 / 22.7 | 28.5 | 22.9 | -19.8% | **better** |
| clear 1,000 rows (script ms) | 30.3 / 30.0 | 26.1 / 25.6 | 30.2 | 26.0 | -14.1% | **better** |
| ready memory (MB) | 2.4 / 2.4 | 2.2 / 2.2 | 2.4 | 2.2 | -9.3% | **better** |
| memory with 1,000 rows (MB) | 9.6 / 9.6 | 8.4 / 8.4 | 9.6 | 8.4 | -12.1% | **better** |
| memory after create/clear ×5 (MB) | 4.2 / 4.2 | 4.0 / 4.0 | 4.2 | 4.0 | -5.0% | **better** |
| uncompressed size (kB) | 484 / 484 | 435 / 435 | 484 | 435 | -10.3% | **better** |
| compressed size (kB) | 136 / 136 | 123 / 123 | 136 | 123 | -9.9% | **better** |
| first paint (ms) † | 813 / 802 | 717 / 732 | 807 | 724 | -10.3% | **better** |

Lower is better everywhere. A change counts only when every pass agrees in direction with no overlap between per-pass medians and the pooled change is at least 2%.

Versions: vanillajs-keyed, react-hooks-v19.2.0-keyed, react-redux-v19.0.0 + 9.2.0-keyed, effect-ui-v4.2.1-keyed, effect-ui-react-main-v0.3.2-keyed, effect-ui-react-npm-v0.3.2-keyed
