package chibisensei

import "math"

const (
	minMaxTrainSeconds   = 300  // the trainer always gets five minutes
	quickMaxTrainSeconds = 1800 // preset quick trains at most 30 minutes
	artifactSlackMB      = 50   // adapter, metrics, samples, status and manifest
	baseGGUFMinutes      = 3    // converting and downloading the base GGUF
	defaultOverheadMin   = 11   // non-training minutes (without evaluation) of a profile without a measured overhead_minutes
)

type PlanSplit struct {
	Train int `json:"train"`
	Val   int `json:"val"`
	Eval  int `json:"eval"`
}

type Plan struct {
	Preset                string    `json:"preset"`
	ProfileID             string    `json:"profile_id"`
	Method                string    `json:"method"`
	Hyper                 Hyper     `json:"hyper"`
	Split                 PlanSplit `json:"split"`
	EstimateMinutes       int       `json:"estimate_minutes"`
	SessionTimeoutMinutes int       `json:"session_timeout_minutes"`
	EvalSamples           int       `json:"eval_samples"`
	MaxNewTokens          int       `json:"max_new_tokens"`    // profile.Eval by recipe
	MaxTrainSeconds       int       `json:"max_train_seconds"` // session minus 1.5 x the non-training estimate, >= 300
	NeedBaseGGUF          bool      `json:"need_base_gguf"`
	ArtifactsEstimatedMB  int       `json:"artifacts_estimated_mb"` // tuned GGUF (+ base GGUF) + 50
	DataRev               int64     `json:"data_rev"`
	Trainable             bool      `json:"trainable"`
	ReasonKey             string    `json:"reason_key"`
	// TrainFloorRaised is set when the remote timeout clips the session so far that the training budget fell below
	// the 300 s floor and was raised to it. MinRemoteTimeoutMinutes is the smallest kaggle.remote_timeout_minutes
	// under which the budget keeps the floor (0 when the plan did not need to raise it).
	TrainFloorRaised        bool `json:"train_floor_raised"`
	MinRemoteTimeoutMinutes int  `json:"min_remote_timeout_minutes"`
}

type PlanInput struct {
	Project              Project
	Profile              *Profile
	Rows                 []SplitRow
	Split                SplitResult
	Preset               string // "" = the project's preset
	RemoteTimeoutMinutes int
	NeedBaseGGUF         bool
}

// evalMinutes is the time of both evaluation passes: samples x tokens per sample over both passes / generation speed.
func evalMinutes(p *Profile, recipe string, samples, maxNew int) float64 {
	tokens := p.Eval.AvgAnswerTokensAssistant
	if recipe == RecipeSpecialist {
		tokens = p.Eval.AvgAnswerTokensSpecialist
	}
	if tokens <= 0 {
		tokens = 2 * int(math.Ceil(0.4*float64(maxNew)))
	}
	return float64(samples) * float64(tokens) / p.Training.T4GenTokensPerSecond / 60
}

// ComputePlan derives the training plan; a computed plan is trainable. Overrides that do not fit the profile
// are a *ValidationError.
func ComputePlan(in PlanInput) (Plan, error) {
	p := in.Profile
	if is := ValidateOverrides(in.Project.Overrides, p); len(is) > 0 {
		return Plan{}, &ValidationError{Issues: is}
	}
	preset := in.Preset
	if preset == "" {
		preset = in.Project.Preset
	}
	if preset == "" {
		preset = "balanced"
	}
	method := in.Project.Overrides.Method
	if method == "" {
		method = p.Training.MethodDefault
	}
	if p.Training.LR[method] <= 0 && in.Project.Overrides.LearningRate <= 0 {
		return Plan{}, &ValidationError{Issues: []Issue{badOverride("method", "The profile does not support this method.")}}
	}
	var trainEst []int
	for _, r := range in.Rows {
		if in.Split.Assign[r.ID] == "train" {
			trainEst = append(trainEst, r.EstTokens)
		}
	}
	p95 := Percentile(trainEst, 0.95)
	hyper, evalSamples := PresetHyper(p, preset, method, len(trainEst), p95, in.Project.Overrides)
	var trainTok float64
	for _, e := range trainEst {
		trainTok += float64(min(e, hyper.MaxSeqLen))
	}
	maxNew := p.Eval.MaxNewTokensAssistant
	if in.Project.Recipe == RecipeSpecialist {
		maxNew = p.Eval.MaxNewTokensSpecialist
	}
	samples := min(evalSamples, in.Split.Counts.Eval)
	trainMin := trainTok * float64(hyper.Epochs) / p.Training.T4TokensPerSecond / 60
	if preset == "quick" && trainMin > 30 {
		trainMin = 30
	}
	// Non-training time: one measured overhead per profile (environment, download and load, merge, GGUF; proof runs of
	// 2026-11-25), the evaluation from the measured answer length and generation speed, and the base GGUF when this
	// run has to produce it.
	nonTrain := float64(p.Training.OverheadMinutes)
	if nonTrain < 3 {
		nonTrain = defaultOverheadMin
	}
	nonTrain += evalMinutes(p, in.Project.Recipe, samples, maxNew)
	if in.NeedBaseGGUF {
		nonTrain += baseGGUFMinutes
	}
	estimate := int(math.Ceil(nonTrain + trainMin - 1e-9))
	session := int(math.Ceil(1.5*float64(estimate) + 15))
	if session < 30 {
		session = 30
	}
	if in.RemoteTimeoutMinutes > 0 && session > in.RemoteTimeoutMinutes {
		session = in.RemoteTimeoutMinutes
	}
	reserve := int(math.Ceil(1.5*nonTrain*60 - 1e-6)) // seconds kept for everything after training
	maxTrain := session*60 - reserve
	if preset == "quick" && maxTrain > quickMaxTrainSeconds {
		maxTrain = quickMaxTrainSeconds
	}
	raised := false
	minTimeout := 0
	if maxTrain < minMaxTrainSeconds {
		maxTrain, raised = minMaxTrainSeconds, true
		minTimeout = (minMaxTrainSeconds + reserve + 59) / 60
	}
	artifacts := p.GGUF.EstimatedMB + artifactSlackMB
	if in.NeedBaseGGUF {
		artifacts += p.GGUF.EstimatedMB
	}
	return Plan{Preset: preset, ProfileID: p.ID, Method: method, Hyper: hyper,
		Split:           PlanSplit{Train: in.Split.Counts.Train, Val: in.Split.Counts.Val, Eval: in.Split.Counts.Eval},
		EstimateMinutes: estimate, SessionTimeoutMinutes: session, EvalSamples: samples, MaxNewTokens: maxNew,
		MaxTrainSeconds: maxTrain, NeedBaseGGUF: in.NeedBaseGGUF, ArtifactsEstimatedMB: artifacts,
		DataRev: in.Project.DataRev, Trainable: true, ReasonKey: "",
		TrainFloorRaised: raised, MinRemoteTimeoutMinutes: minTimeout}, nil
}
