#!/usr/bin/env bash
# Linux counterpart of resource-sampler.ps1, same commands and output. Needs root
# (cgroup v2): "start <pid>" moves that process into a cgroup of its own, which
# everything it starts inherits; "kill" ends them all. Memory is the cgroup's
# anonymous memory.
set -euo pipefail
export LC_ALL=C

ROOT=/sys/fs/cgroup
GROUP=$ROOT/bench-$$
echo +memory >$ROOT/cgroup.subtree_control
mkdir "$GROUP"
trap 'rmdir "$GROUP" 2>/dev/null || true' EXIT

cpu_us() { local key value; while read -r key value; do [ "$key" = usage_usec ] && REPLY=$value && return; done <"$GROUP/cpu.stat"; }
anon_bytes() { local key value; while read -r key value; do [ "$key" = anon ] && REPLY=$value && return; done <"$GROUP/memory.stat"; }

running=false
echo ready
while true; do
  if $running; then
    status=0
    IFS= read -r -t 0.5 line || status=$?
    if [ $status -gt 128 ]; then
      anon_bytes; sum=$((sum + REPLY)); samples=$((samples + 1))
      [ "$REPLY" -gt "$peak" ] && peak=$REPLY
      cpu_us; now=${EPOCHREALTIME/./}
      cores=$(((REPLY - cpu) * 1000 / (now - at)))
      [ $cores -gt $peak_cores ] && peak_cores=$cores
      cpu=$REPLY at=$now
      continue
    fi
    [ $status -eq 0 ] || exit 0
  else
    IFS= read -r line || exit 0
  fi

  case $line in
    start\ *)
      error=
      echo "${line#start }" 2>/dev/null >"$GROUP/cgroup.procs" || error='could not move the process into the cgroup'
      cpu_us; first_cpu=$REPLY cpu=$REPLY
      begin=${EPOCHREALTIME/./} at=$begin
      sum=0 peak=0 samples=0 peak_cores=0 running=true
      ;;
    kill)
      echo 1 >"$GROUP/cgroup.kill"
      ;;
    stop)
      running=false
      cpu_us; used=$((REPLY - first_cpu)) elapsed=$((${EPOCHREALTIME/./} - begin))
      [ $samples -gt 0 ] || error=${error:-no samples}
      if [ -n "$error" ]; then
        echo "{\"error\":\"$error\"}"
      else
        awk -v used=$used -v elapsed=$elapsed -v pc=$peak_cores -v sum=$sum -v n=$samples -v peak=$peak 'BEGIN {
          printf "{\"cpuSeconds\":%.2f,\"meanCores\":%.2f,\"peakCores\":%.2f,\"meanMemoryMb\":%.0f,\"peakMemoryMb\":%.0f,\"samples\":%d}\n",
            used / 1e6, used / elapsed, pc / 1000, sum / n / 1048576, peak / 1048576, n }'
      fi
      ;;
  esac
done
