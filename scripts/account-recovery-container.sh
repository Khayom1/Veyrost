#!/usr/bin/env bash
# Private Linux operator. Build and rehearse before bringing any recovery material.
set +x
set -euo pipefail
umask 077
ulimit -c 0
stage=arguments
fail(){ printf 'Recovery environment stopped at %s. No release approval.\n' "$stage" >&2; exit 1; }
trap fail ERR
[[ $# == 2 || ( $# == 6 && $1 == --restore ) ]] || fail
mode=$1
[[ $mode == --build || $mode == --check || $mode == --fixture || $mode == --restore ]] || fail
for tool in docker python3 realpath stat timeout sha256sum; do command -v "$tool" >/dev/null || fail; done
[[ $(id -u) != 0 ]] || fail
source_root=$(cd "$(dirname "$0")/.." && pwd -P)
stage=local-engine
# Never send an archive/key to a remote Docker endpoint or SSH context.
[[ -z ${DOCKER_HOST:-} || $DOCKER_HOST == unix:///* ]] || fail
endpoint=$(docker context inspect --format '{{.Endpoints.docker.Host}}')
[[ $endpoint == unix:///* && $(docker version --format '{{.Server.Os}}') == linux ]] || fail
record=$(realpath -m -- "$2")
[[ $record != "$source_root" && $record != "$source_root/"* && $record != *,* && $record != *$'\n'* ]] || fail
temporary=$(mktemp -d)
container=
cleanup(){
 if [[ -n $container ]]; then docker rm -f "$container" >/dev/null 2>&1 || true; fi
 rm -rf -- "$temporary"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
if [[ $mode == --build ]]; then
 stage=reviewed-source
 command -v git >/dev/null
 files=(account-postgres-recovery.sh account-recovery-entry.sh account-recovery-metadata.py
        account-recovery-metadata.sql account-recovery-fixture.sql account-recovery-acceptance.sh)
 for file in "${files[@]}"; do
  git -C "$source_root" ls-files --error-unmatch "scripts/$file" >/dev/null
  git -C "$source_root" diff --quiet HEAD -- "scripts/$file"
  cp -- "$source_root/scripts/$file" "$temporary/"
 done
 git -C "$source_root" ls-files --error-unmatch recovery/Dockerfile >/dev/null
 git -C "$source_root" diff --quiet HEAD -- recovery/Dockerfile
 cp -- "$source_root/recovery/Dockerfile" "$temporary/Dockerfile"
 revision=$(git -C "$source_root" rev-parse HEAD)
 [[ $revision =~ ^[a-f0-9]{40}$ && ! -e $record ]]
 stage=image-build
 docker build --pull --label "org.opencontainers.image.revision=$revision" \
   --iidfile "$temporary/image-id" "$temporary"
 image=$(cat "$temporary/image-id")
 [[ $image =~ ^sha256:[a-f0-9]{64}$ ]]
 printf '{"image":"%s","source":"%s"}\n' "$image" "$revision" > "$record"
 chmod 600 "$record"
 printf '%s\n' 'IMAGE BUILT. Run --check and --fixture before private restore. No archive or key was mounted.'
 exit 0
fi
stage=image-record
[[ -f $record && -O $record && ! -L $record && $(stat -c %a "$record") == 600 ]]
mapfile -t image_record < <(python3 - "$record" <<'PY'
import json,re,sys
v=json.load(open(sys.argv[1]))
if set(v)!={'image','source'} or not re.fullmatch(r'sha256:[a-f0-9]{64}',v['image']) or not re.fullmatch(r'[a-f0-9]{40}',v['source']):sys.exit(1)
print(v['image']);print(v['source'])
PY
)
[[ ${#image_record[@]} == 2 ]]
image=${image_record[0]}
[[ $(docker image inspect --format '{{.Id}}' "$image") == "$image" ]]
[[ $(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image") == "${image_record[1]}" ]]
uid=$(id -u)
gid=$(id -g)
printf 'recovery:x:%s:%s:Recovery:/work:/bin/bash\n' "$uid" "$gid" > "$temporary/passwd"
printf 'recovery:x:%s:\n' "$gid" > "$temporary/group"
args=(--pull never --network none --read-only --cap-drop ALL
 --security-opt no-new-privileges:true --pids-limit 96 --cpus 2 --memory 2g --memory-swap 2g
 --ulimit core=0:0 --ulimit nofile=256:256 --log-driver none --user "$uid:$gid"
 --tmpfs "/work:rw,noexec,nosuid,nodev,size=1073741824,mode=0700,uid=$uid,gid=$gid"
 --tmpfs /tmp:rw,noexec,nosuid,nodev,size=536870912,mode=1777 --shm-size 64m
 --mount "type=bind,source=$temporary/passwd,target=/etc/passwd,readonly"
 --mount "type=bind,source=$temporary/group,target=/etc/group,readonly")
if [[ $mode == --restore ]]; then
 stage=private-inputs
 [[ -t 0 && -t 1 ]]
 paths=()
 for raw in "$3" "$4" "$5" "$6"; do
  [[ ! -L $raw ]]
  path=$(realpath -e -- "$raw")
  [[ -O $path && $path != *,* && $path != *$'\n'* && $path != "$source_root" && $path != "$source_root/"* ]]
  paths+=("$path")
 done
 [[ -f ${paths[0]} && -d ${paths[1]} && -f ${paths[2]} && -f ${paths[3]} ]]
 [[ $(stat -c %a "${paths[1]}") == 700 ]]
 for index in 0 2 3; do [[ $(stat -c %a "${paths[$index]}") == 600 ]]; done
 python3 "$source_root/scripts/account-recovery-metadata.py" validate "${paths[0]}"
 # All mounts are read-only, and only these four explicitly selected inputs exist.
 args+=(--interactive --tty
   --mount "type=bind,source=${paths[0]},target=/input/metadata.json,readonly"
   --mount "type=bind,source=${paths[1]},target=/input/archive,readonly"
   --mount "type=bind,source=${paths[2]},target=/input/identity.age,readonly"
   --mount "type=bind,source=${paths[3]},target=/input/manifest-pin,readonly")
fi
stage=container-create
container=$(docker create "${args[@]}" "$image" "$mode")
[[ $container =~ ^[a-f0-9]{64}$ ]]
stage=container-policy
docker inspect "$container" > "$temporary/inspect.json"
python3 - "$temporary/inspect.json" "$image" "$uid:$gid" <<'PY'
import json,sys
c=json.load(open(sys.argv[1]))[0];h=c['HostConfig']
assert c['Image']==sys.argv[2] and c['Config']['User']==sys.argv[3]
assert h['NetworkMode']=='none' and h['ReadonlyRootfs'] and not h['Privileged']
assert h['PidsLimit']==96 and h['NanoCpus']==2000000000
assert h['Memory']==2147483648 and h['MemorySwap']==2147483648
assert h['LogConfig']['Type']=='none'
assert 'ALL' in h['CapDrop'] and not h.get('CapAdd')
assert 'no-new-privileges:true' in h['SecurityOpt']
assert not h.get('PortBindings') and not h.get('Devices')
assert all(not m['RW'] for m in c['Mounts'] if m['Type']=='bind')
assert '/work' in h['Tmpfs'] and '/tmp' in h['Tmpfs']
PY
stage=isolated-run
if [[ $mode == --restore ]]; then
 timeout --foreground --signal TERM --kill-after 15 900 docker start --attach --interactive "$container"
else
 timeout --foreground --signal TERM --kill-after 15 900 docker start --attach "$container"
fi
[[ $(docker inspect --format '{{.State.ExitCode}}' "$container") == 0 ]]
stage=destroy
docker rm "$container" >/dev/null
container=
printf '%s\n' 'RECOVERY CONTAINER REMOVED. No restored database retained; production authorization remains false.'
