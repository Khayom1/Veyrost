import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const assetDir = path.resolve("3d/assets");
const assets = ["service-vehicle", "robot-technician", "robot-assistant"];
const componentBytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const componentCount = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

function readAsset(name) {
  const rawPath = path.join(assetDir, name + ".glb");
  const gzipPath = rawPath + ".gz";
  const raw = fs.readFileSync(rawPath);
  const compressed = fs.readFileSync(gzipPath);
  const bytes = zlib.gunzipSync(compressed);
  assert.deepEqual(bytes, raw, name + " compressed transport must match the committed GLB");
  assert.ok(compressed.length < raw.length, name + " gzip transport should reduce transfer size");
  assert.ok(raw.length < 200_000, name + " raw model must remain mobile-friendly");
  assert.ok(compressed.length < 50_000, name + " compressed model must remain small");

  assert.equal(bytes.readUInt32LE(0), 0x46546c67, name + " GLB magic");
  assert.equal(bytes.readUInt32LE(4), 2, name + " GLB version");
  assert.equal(bytes.readUInt32LE(8), bytes.length, name + " declared container length");

  let offset = 12;
  let json;
  let bin;
  while (offset < bytes.length) {
    assert.ok(offset + 8 <= bytes.length, name + " chunk header bounds");
    const length = bytes.readUInt32LE(offset);
    const type = bytes.readUInt32LE(offset + 4);
    offset += 8;
    assert.ok(offset + length <= bytes.length, name + " chunk payload bounds");
    const chunk = bytes.subarray(offset, offset + length);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString("utf8").trim());
    if (type === 0x004e4942) bin = chunk;
    offset += length;
  }
  assert.ok(json && bin, name + " must contain JSON and BIN chunks");
  assert.equal(json.asset?.version, "2.0");
  assert.ok(json.buffers?.[0]?.byteLength <= bin.length, "embedded buffer length must fit the BIN chunk");
  assert.ok(bin.length - json.buffers[0].byteLength <= 3, "BIN chunk may contain at most three alignment bytes");

  for (const view of json.bufferViews || []) {
    assert.equal(view.buffer, 0, name + " buffer views must use the embedded buffer");
    assert.ok((view.byteOffset || 0) + view.byteLength <= bin.length, name + " buffer view bounds");
  }
  for (const accessor of json.accessors || []) {
    const view = json.bufferViews[accessor.bufferView];
    const elementBytes = componentBytes[accessor.componentType] * componentCount[accessor.type];
    const stride = view.byteStride || elementBytes;
    const end = (accessor.byteOffset || 0) + Math.max(0, accessor.count - 1) * stride + elementBytes;
    assert.ok(end <= view.byteLength, name + " accessor bounds");
  }
  for (const mesh of json.meshes || []) {
    for (const primitive of mesh.primitives || []) {
      assert.ok(primitive.attributes?.POSITION !== undefined, name + " position attribute");
      assert.ok(primitive.attributes?.NORMAL !== undefined, name + " normal attribute");
      assert.ok(primitive.indices !== undefined, name + " indexed geometry");
      const count = json.accessors[primitive.attributes.POSITION].count;
      for (const accessorIndex of Object.values(primitive.attributes)) {
        assert.equal(json.accessors[accessorIndex].count, count, name + " vertex attribute counts");
      }
    }
  }
  return { json, bin, bytes, compressed };
}

test("all service models are deterministic, compressed glTF 2.0 assets with bounded buffers", () => {
  for (const name of assets) readAsset(name);
});

test("service vehicle has two independent door hinges with correctly parented panels", () => {
  const { json } = readAsset("service-vehicle");
  const nodes = json.nodes || [];
  const find = name => nodes.find(node => node.name === name);
  for (const side of ["left", "right"]) {
    const pivot = find("door_" + side + "_pivot");
    const panel = find("door_" + side + "_panel");
    assert.ok(pivot, "missing " + side + " door pivot");
    assert.ok(panel, "missing " + side + " door panel");
    assert.ok((pivot.children || []).includes(nodes.indexOf(panel)), side + " panel must be parented to its hinge");
  }
});

test("both robots expose weighted 50-joint rigs, articulated fingers and four semantic clips", () => {
  for (const name of ["robot-technician", "robot-assistant"]) {
    const { json, bin } = readAsset(name);
    assert.equal(json.skins?.length, 1, name + " skin count");
    const skin = json.skins[0];
    assert.equal(skin.joints.length, 50, name + " joint count");
    const nodeNames = new Set(json.nodes.map(node => node.name));
    for (const bone of ["hips", "spine", "chest", "head", "upper_arm_l", "forearm_l", "hand_l",
      "upper_arm_r", "forearm_r", "hand_r"]) {
      assert.ok(nodeNames.has(bone), name + " missing bone " + bone);
    }
    for (const side of ["l", "r"]) {
      for (const finger of ["thumb", "index", "middle", "ring", "pinky"]) {
        for (let segment = 1; segment <= 3; segment += 1) {
          assert.ok(nodeNames.has(finger + "_" + side + "_" + segment), name + " missing articulated finger joint");
        }
      }
    }
    const clips = new Set((json.animations || []).map(clip => clip.name));
    for (const clip of ["Idle", "Walk", "Repair", "Board"]) assert.ok(clips.has(clip), name + " missing animation clip");
    for (const mesh of json.meshes) {
      for (const primitive of mesh.primitives) {
        const attrs = primitive.attributes;
        assert.ok(attrs.JOINTS_0 !== undefined && attrs.WEIGHTS_0 !== undefined, name + " mesh must be skinned");
        const positionCount = json.accessors[attrs.POSITION].count;
        const joints = json.accessors[attrs.JOINTS_0];
        const weights = json.accessors[attrs.WEIGHTS_0];
        assert.equal(joints.count, positionCount);
        assert.equal(weights.count, positionCount);
        assert.equal(weights.componentType, 5121);
        const view = json.bufferViews[weights.bufferView];
        const start = (view.byteOffset || 0) + (weights.byteOffset || 0);
        const values = bin.subarray(start, start + weights.count * 4);
        for (let index = 0; index < values.length; index += 4) {
          assert.equal(values[index] + values[index + 1] + values[index + 2] + values[index + 3], 255,
            name + " normalized skin weights");
        }
      }
    }
    for (const clip of json.animations) {
      assert.ok(clip.channels.length > 0, name + " animation channels");
      for (const channel of clip.channels) {
        assert.ok(channel.target?.node >= 0 && channel.target.node < json.nodes.length, name + " animation target");
        assert.ok(clip.samplers[channel.sampler], name + " animation sampler");
      }
    }
  }
});
