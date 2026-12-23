"""Minimal GLB reader for contract.py and audit.py (plain Python + numpy, MIT).

Positions are returned in glTF coordinates: metres, +Y up, +Z forward.
"""
from pathlib import Path
import json
import struct
import numpy as np

DTYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16,
          5125: np.uint32, 5126: np.float32}
WIDTHS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT2': 4, 'MAT3': 9, 'MAT4': 16}


def trs_matrix(node):
    if 'matrix' in node:
        return np.array(node['matrix'], float).reshape(4, 4).T
    x, y, z, w = node.get('rotation', (0, 0, 0, 1))
    rotation = np.array([
        [1 - 2*(y*y + z*z), 2*(x*y - z*w), 2*(x*z + y*w)],
        [2*(x*y + z*w), 1 - 2*(x*x + z*z), 2*(y*z - x*w)],
        [2*(x*z - y*w), 2*(y*z + x*w), 1 - 2*(x*x + y*y)]])
    result = np.eye(4)
    result[:3, :3] = rotation * np.array(node.get('scale', (1, 1, 1)), float)
    result[:3, 3] = node.get('translation', (0, 0, 0))
    return result


class GLB:
    def __init__(self, path):
        self.path = Path(path)
        data = self.path.read_bytes()
        magic, version, size = struct.unpack_from('<III', data)
        assert (magic, version, size) == (0x46546C67, 2, len(data)), self.path
        length = struct.unpack_from('<I', data, 12)[0]
        self.doc = json.loads(data[20:20 + length])
        self.bin = data[28 + length:]
        self.nodes = self.doc.get('nodes', [])
        self.parent = {child: i for i, node in enumerate(self.nodes) for child in node.get('children', [])}
        self._world = {}
        self._pose = {}

    def world(self, index):
        if index not in self._world:
            node = self.nodes[index]
            override = self._pose.get(node.get('name'))
            local = trs_matrix({**node, **override} if override else node)
            parent = self.parent.get(index)
            self._world[index] = local if parent is None else self.world(parent) @ local
        return self._world[index]

    def accessor(self, index):
        accessor = self.doc['accessors'][index]
        assert 'sparse' not in accessor, (self.path, 'sparse accessor')
        view = self.doc['bufferViews'][accessor['bufferView']]
        dtype = np.dtype(DTYPES[accessor['componentType']]).newbyteorder('<')
        width, count = WIDTHS[accessor['type']], accessor['count']
        offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        item = dtype.itemsize * width
        stride = view.get('byteStride', item)
        raw = np.frombuffer(self.bin, np.uint8, stride * (count - 1) + item, offset)
        if stride != item:
            raw = raw[(np.arange(count)[:, None] * stride + np.arange(item)).ravel()]
        result = raw.view(dtype).reshape(count, width)
        if accessor.get('normalized'):
            result = result / np.iinfo(DTYPES[accessor['componentType']]).max
        return result

    def clips(self):
        return [a.get('name', '') for a in self.doc.get('animations', [])]

    def sample(self, clip, time):
        """Node name -> {translation/rotation/scale} of one clip at ``time`` seconds."""
        animation = next(a for a in self.doc['animations'] if a.get('name') == clip)
        result = {}
        for channel in animation['channels']:
            target = channel['target']
            if 'node' not in target or target['path'] == 'weights':
                continue
            sampler = animation['samplers'][channel['sampler']]
            times = np.asarray(self.accessor(sampler['input']), float).ravel()
            values = np.asarray(self.accessor(sampler['output']), float)
            mode = sampler.get('interpolation', 'LINEAR')
            if mode == 'CUBICSPLINE':
                values, mode = values[1::3], 'LINEAR'
            after = int(np.searchsorted(times, time, 'right'))
            a, b = max(after - 1, 0), min(after, len(times) - 1)
            f = 0 if a == b or mode == 'STEP' else (time - times[a]) / (times[b] - times[a])
            first, second = values[a], values[b]
            if target['path'] == 'rotation' and np.dot(first, second) < 0:
                second = -second
            value = first * (1 - f) + second * f
            if target['path'] == 'rotation':
                value = value / np.linalg.norm(value)
            result.setdefault(self.nodes[target['node']].get('name'), {})[target['path']] = value
        return result

    def duration(self, clip):
        animation = next(a for a in self.doc['animations'] if a.get('name') == clip)
        return max(float(self.accessor(s['input']).max()) for s in animation['samplers'])

    def pose(self, values=None):
        """Override node transforms by node name (from ``sample``), None for rest.

        Binding by name is what the game runtime does with shared libraries.
        """
        self._pose = values or {}
        self._world = {}

    def primitives(self, attributes_too=False):
        """Yield dicts per mesh primitive with rest-pose world positions.

        Skinned primitives are posed with the joint node transforms of the file,
        unskinned ones with their node transform. ``attributes_too`` adds posed
        normals and the vertex colours (RGB) for rendering.
        """
        for node_index, node in enumerate(self.nodes):
            if 'mesh' not in node:
                continue
            skin = self.doc['skins'][node['skin']] if 'skin' in node else None
            if skin:
                if 'inverseBindMatrices' in skin:
                    inverse = self.accessor(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
                else:
                    inverse = np.tile(np.eye(4), (len(skin['joints']), 1, 1))
                joint = np.array([self.world(j) for j in skin['joints']]) @ inverse
            for primitive in self.doc['meshes'][node['mesh']]['primitives']:
                attributes = primitive['attributes']
                local = np.asarray(self.accessor(attributes['POSITION']), float)
                homogeneous = np.c_[local, np.ones(len(local))]
                if skin and 'JOINTS_0' in attributes:
                    joints = np.asarray(self.accessor(attributes['JOINTS_0']), int)
                    weights = np.asarray(self.accessor(attributes['WEIGHTS_0']), float)
                    blended = np.einsum('vw,vwij->vij', weights, joint[joints])
                    positions = np.einsum('vij,vj->vi', blended, homogeneous)[:, :3]
                    linear = blended[:, :3, :3]
                else:
                    positions = (homogeneous @ self.world(node_index).T)[:, :3]
                    linear = np.broadcast_to(self.world(node_index)[:3, :3], (len(local), 3, 3))
                extra = {}
                if attributes_too:
                    if 'NORMAL' in attributes:
                        # Cofactor matrix: right for non-uniform scale, safe at scale zero.
                        a, b, c = linear[:, :, 0], linear[:, :, 1], linear[:, :, 2]
                        cofactor = np.stack((np.cross(b, c), np.cross(c, a), np.cross(a, b)), axis=2)
                        normals = np.einsum('vij,vj->vi', cofactor,
                                            np.asarray(self.accessor(attributes['NORMAL']), float))
                        length = np.linalg.norm(normals, axis=1, keepdims=True)
                        extra['normals'] = normals / np.maximum(length, 1e-12)
                    if 'COLOR_0' in attributes:
                        extra['colors'] = np.asarray(self.accessor(attributes['COLOR_0']), float)[:, :3]
                indices = (np.asarray(self.accessor(primitive['indices']), np.int64).ravel()
                           if 'indices' in primitive else np.arange(len(local)))
                yield dict(node=node.get('name', str(node_index)), positions=positions,
                           triangles=indices.reshape(-1, 3), material=primitive.get('material', 0),
                           skinned=bool(skin), **extra)

    def bones(self):
        """Joint name -> (parent name or '', rest world matrix) of every skin."""
        result = {}
        for skin in self.doc.get('skins', []):
            joints = set(skin['joints'])
            for j in skin['joints']:
                parent = self.parent.get(j)
                name = self.nodes[parent]['name'] if parent in joints else ''
                result[self.nodes[j]['name']] = (name, self.world(j))
        return result
