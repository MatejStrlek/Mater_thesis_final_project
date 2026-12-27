# Results of repro.js, 2026-12-27

Linux container on the study PC. Each pair of runs (4 and 2 CPUs) ran at the same time.

## First pair, 4 CPUs

```
/confirm 1 reloads 304 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 296,
 "getTagName -> WebDriverError: unknown error: unhandled inspector error: {\"code\":-32000,\"message\":\"Node with given id does not belong to the document\"}": 8
}
/plain 0 reloads 344 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 344
}
/confirm 2 reloads 308 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 308
}
```

## First pair, 2 CPUs

```
/confirm 2 reloads 145 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 142,
 "getTagName -> WebDriverError: unknown error: unhandled inspector error: {\"code\":-32000,\"message\":\"Node with given id does not belong to the document\"}": 3
}
/plain 0 reloads 167 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 167
}
/confirm 1 reloads 147 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 146,
 "getTagName -> WebDriverError: unknown error: unhandled inspector error: {\"code\":-32000,\"message\":\"Node with given id does not belong to the document\"}": 1
}
```

## Second pair, run with run.sh, 4 CPUs

```
ChromeDriver 151.0.7922.138 (41fa82442390a4d4456c78f2d69a832d5720cb27-refs/branch-heads/7922@{#2891})
/plain 0 reloads 340 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 340
}
/confirm 1 reloads 302 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 301,
 "getTagName -> WebDriverError: unknown error: unhandled inspector error: {\"code\":-32000,\"message\":\"Node with given id does not belong to the document\"}": 1
}
/confirm 2 reloads 304 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 303,
 "getTagName -> WebDriverError: unknown error: unhandled inspector error: {\"code\":-32000,\"message\":\"Node with given id does not belong to the document\"}": 1
}
```

## Second pair, run with run.sh, 2 CPUs

```
ChromeDriver 151.0.7922.138 (41fa82442390a4d4456c78f2d69a832d5720cb27-refs/branch-heads/7922@{#2891})
/confirm 2 reloads 148 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 148
}
/plain 0 reloads 169 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 169
}
/confirm 1 reloads 148 {
 "getTagName -> StaleElementReferenceError: stale element reference: stale element not found": 147,
 "getTagName -> WebDriverError: unknown error: unhandled inspector error: {\"code\":-32000,\"message\":\"Node with given id does not belong to the document\"}": 1
}
```

The script was then only reformatted. A check run of the final version (4 CPUs, 45 s)
gave 1 wrong error in 588 reloads with the dialog and none in 329 without it.

An earlier, simpler page (no redirect, no dialog, 60 rows) gave no wrong error in 1,518 reloads.
