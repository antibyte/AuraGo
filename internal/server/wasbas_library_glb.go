package server

import (
	"bytes"
	"encoding/binary"
	"encoding/json"

	"aurago/internal/gamemaker"
)

// Only the two bundled humanoid libraries use this path. Keep the model's
// original scene, materials and skin. Copy only animation samples and bind
// channels by bone name, since the marine rig uses different node indices.
type wasbasGLB struct {
	Nodes   []struct{ Name string }
	Buffers []struct {
		ByteLength int
		URI        string
	}
	Views      []json.RawMessage `json:"bufferViews"`
	Accessors  []json.RawMessage
	Animations []wasbasGLBAnimation
}

type wasbasGLBAnimation struct {
	Name     string `json:"name"`
	Channels []struct {
		Sampler int `json:"sampler"`
		Target  struct {
			Node int    `json:"node"`
			Path string `json:"path"`
		} `json:"target"`
	} `json:"channels"`
	Samplers []struct {
		Input         int    `json:"input"`
		Output        int    `json:"output"`
		Interpolation string `json:"interpolation,omitempty"`
	} `json:"samplers"`
}

func wasbasGLBParts(data []byte) (wasbasGLB, []byte, []byte, error) {
	var doc wasbasGLB
	bad := gamemaker.ErrNotFound
	read := binary.LittleEndian.Uint32
	if len(data) < 28 || len(data) > wasbasMaxAssetBytes || string(data[:4]) != "glTF" || read(data[4:]) != 2 ||
		read(data[8:]) != uint32(len(data)) || string(data[16:20]) != "JSON" || read(data[12:]) > uint32(len(data)-28) {
		return doc, nil, nil, bad
	}
	end := 20 + int(read(data[12:]))
	meta, bin := data[20:end], data[end+8:]
	if end%4 != 0 || len(bin)%4 != 0 || read(data[end:]) != uint32(len(bin)) || string(data[end+4:end+8]) != "BIN\x00" ||
		json.Unmarshal(meta, &doc) != nil || len(doc.Buffers) != 1 || doc.Buffers[0].URI != "" ||
		doc.Buffers[0].ByteLength > len(bin) || doc.Buffers[0].ByteLength < len(bin)-3 {
		return doc, nil, nil, bad
	}
	return doc, meta, bin, nil
}

func wasbasAnimatedGLB(model, library []byte, clips []wasbasClip) ([]byte, error) {
	dst, meta, payload, err := wasbasGLBParts(model)
	if err != nil || len(dst.Animations) != 0 {
		return nil, gamemaker.ErrNotFound
	}
	src, _, samples, err := wasbasGLBParts(library)
	if err != nil || len(clips) == 0 || len(src.Animations) != len(clips) {
		return nil, gamemaker.ErrNotFound
	}
	bones := make(map[string]int, len(dst.Nodes))
	for i, node := range dst.Nodes {
		if _, ok := bones[node.Name]; ok {
			bones[node.Name] = -1
		} else {
			bones[node.Name] = i
		}
	}

	var bin bytes.Buffer
	bin.Write(payload)
	copied := make(map[int]int)
	// The catalog stores tightly packed float samples with one view per
	// accessor. Share time tracks and omit the library's demonstration mesh.
	sample := func(index int) (int, error) {
		if id, ok := copied[index]; ok {
			return id, nil
		}
		var acc struct {
			BufferView    int       `json:"bufferView"`
			ComponentType int       `json:"componentType"`
			Count         int       `json:"count"`
			Type          string    `json:"type"`
			Min           []float64 `json:"min,omitempty"`
			Max           []float64 `json:"max,omitempty"`
			ByteOffset    int       `json:"byteOffset,omitempty"`
		}
		var view struct {
			Buffer     int `json:"buffer"`
			ByteOffset int `json:"byteOffset"`
			ByteLength int `json:"byteLength"`
			ByteStride int `json:"byteStride,omitempty"`
		}
		if index < 0 || index >= len(src.Accessors) || json.Unmarshal(src.Accessors[index], &acc) != nil ||
			acc.BufferView < 0 || acc.BufferView >= len(src.Views) || json.Unmarshal(src.Views[acc.BufferView], &view) != nil {
			return 0, gamemaker.ErrNotFound
		}
		width := map[string]int{"SCALAR": 4, "VEC3": 12, "VEC4": 16}[acc.Type]
		if width == 0 || acc.ComponentType != 5126 || acc.Count < 1 || acc.ByteOffset != 0 || view.Buffer != 0 || view.ByteStride != 0 ||
			view.ByteOffset < 0 || view.ByteLength <= 0 || view.ByteLength%4 != 0 || view.ByteOffset > len(samples)-view.ByteLength ||
			acc.Count > view.ByteLength/width || bin.Len()+view.ByteLength > wasbasMaxAssetBytes {
			return 0, gamemaker.ErrNotFound
		}
		chunk := samples[view.ByteOffset : view.ByteOffset+view.ByteLength]
		view.ByteOffset = bin.Len()
		bin.Write(chunk)
		acc.BufferView = len(dst.Views)
		id := len(dst.Accessors)
		v, _ := json.Marshal(view)
		a, _ := json.Marshal(acc)
		dst.Views = append(dst.Views, v)
		dst.Accessors = append(dst.Accessors, a)
		copied[index] = id
		return id, nil
	}
	names := make(map[string]bool, len(clips))
	for _, clip := range clips {
		names[clip.Name] = true
	}
	for _, anim := range src.Animations {
		if !names[anim.Name] || len(anim.Channels) == 0 {
			return nil, gamemaker.ErrNotFound
		}
		delete(names, anim.Name)
		for i, ch := range anim.Channels {
			if ch.Target.Node < 0 || ch.Target.Node >= len(src.Nodes) || ch.Sampler < 0 || ch.Sampler >= len(anim.Samplers) {
				return nil, gamemaker.ErrNotFound
			}
			name := src.Nodes[ch.Target.Node].Name
			target, ok := bones[name]
			if !ok || name == "" || target < 0 {
				return nil, gamemaker.ErrNotFound
			}
			anim.Channels[i].Target.Node = target
		}
		for i, s := range anim.Samplers {
			if anim.Samplers[i].Input, err = sample(s.Input); err != nil {
				return nil, err
			}
			if anim.Samplers[i].Output, err = sample(s.Output); err != nil {
				return nil, err
			}
		}
	}

	var root map[string]json.RawMessage
	if err = json.Unmarshal(meta, &root); err != nil {
		return nil, err
	}
	for key, value := range map[string]any{
		"animations": src.Animations, "accessors": dst.Accessors, "bufferViews": dst.Views,
		"buffers": []map[string]int{{"byteLength": bin.Len()}},
	} {
		if root[key], err = json.Marshal(value); err != nil {
			return nil, err
		}
	}
	encoded, err := json.Marshal(root)
	if err != nil {
		return nil, err
	}
	for len(encoded)%4 != 0 {
		encoded = append(encoded, ' ')
	}
	size := 28 + len(encoded) + bin.Len()
	if size > wasbasMaxAssetBytes {
		return nil, gamemaker.ErrNotFound
	}
	out := binary.LittleEndian.AppendUint32([]byte("glTF"), 2)
	out = binary.LittleEndian.AppendUint32(out, uint32(size))
	out = binary.LittleEndian.AppendUint32(out, uint32(len(encoded)))
	out = append(out, "JSON"...)
	out = append(out, encoded...)
	out = binary.LittleEndian.AppendUint32(out, uint32(bin.Len()))
	out = append(out, "BIN\x00"...)
	return append(out, bin.Bytes()...), nil
}
