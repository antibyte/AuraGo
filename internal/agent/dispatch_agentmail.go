package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"time"

	"aurago/internal/agentmail"
	"aurago/internal/config"
	"aurago/internal/security"
	"aurago/internal/tools"
)

type agentMailArgs struct {
	Operation    string
	InboxID      string
	MessageID    string
	ThreadID     string
	DraftID      string
	AttachmentID string
	Limit        int
	Cursor       string
	After        string
	Labels       []string
	AddLabels    []string
	RemoveLabels []string
	To           []string
	CC           []string
	BCC          []string
	Subject      string
	Text         string
	HTML         string
	Username     string
	Domain       string
	DisplayName  string
	Attachments  []agentmail.AttachmentInput
}

var agentMailMutatingOperations = map[string]struct{}{
	"create_inbox":          {},
	"update_inbox":          {},
	"delete_inbox":          {},
	"update_message_labels": {},
	"delete_message":        {},
	"send_message":          {},
	"reply_message":         {},
	"reply_all_message":     {},
	"forward_message":       {},
	"create_draft":          {},
	"update_draft":          {},
	"delete_draft":          {},
	"send_draft":            {},
}

func dispatchAgentMailCases(ctx context.Context, tc ToolCall, dc *DispatchContext) (string, bool) {
	if dc == nil || dc.Cfg == nil {
		return agentMailError("config is not available"), true
	}
	cfg := dc.Cfg
	if !cfg.AgentMail.Enabled {
		return agentMailError("AgentMail is not enabled. Enable agentmail.enabled in config.yaml."), true
	}
	req := decodeAgentMailArgs(tc, cfg.AgentMail.InboxID)
	if req.Operation == "" {
		return agentMailError("'operation' is required"), true
	}
	if cfg.AgentMail.ReadOnly {
		if _, mutating := agentMailMutatingOperations[req.Operation]; mutating {
			return agentMailError("AgentMail is in read-only mode. Disable agentmail.readonly to allow this operation."), true
		}
	}
	amCfg := agentmail.ConfigFromAppConfig(cfg.AgentMail)
	if strings.HasPrefix(req.Operation, "delete_") && !cfg.AgentMail.AllowDelete {
		return agentMailError("AgentMail deletion is disabled. Enable agentmail.allow_delete to allow this operation."), true
	}
	client, err := agentmail.NewClient(agentmail.ClientConfig{
		BaseURL: amCfg.BaseURL,
		APIKey:  amCfg.APIKey,
	})
	if err != nil {
		return agentMailError(err.Error()), true
	}
	opCtx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()

	result, err := executeAgentMailOperation(opCtx, client, amCfg, req, cfg)
	if err != nil {
		return agentMailError(err.Error()), true
	}
	reference := req.InboxID + "/" + req.MessageID + "/" + req.ThreadID + "/" + req.DraftID + "/" + req.AttachmentID
	return sanitizeAgentMailToolResult(opCtx, dc.Guardian, dc.LLMGuardian, cfg.LLMGuardian.ScanEmails, reference, result), true
}

// Keep the operation outcome separate from release of untrusted response data.
// In particular, withholding a send response must not invite a repeated send.
func sanitizeAgentMailToolResult(ctx context.Context, guardian *security.Guardian, scanner emailContentEvaluator, scanEmails bool, reference string, data map[string]interface{}) string {
	output := agentMailSuccess(data)
	var held *security.GuardianResult
	checked := guardian.ProtectExternal(ctx, security.ExternalEmail, output)
	if checked.Quarantined {
		result := security.ContentScanQuarantine(checked.Reason)
		held = &result
	}
	if guardian != nil && guardian.ScanForInjectionLocal(output).Level >= security.ThreatHigh {
		result := security.ContentScanQuarantine(security.QuarantineSuspicious)
		held = &result
	}
	if held == nil && scanEmails {
		result := security.ContentScanQuarantine(security.QuarantineUnavailable)
		if guardian != nil && scanner != nil {
			result = scanner.EvaluateContent(ctx, "agentmail_tool", output)
		}
		if result.Decision != security.DecisionAllow {
			held = &result
		}
	}
	if held != nil {
		return agentMailSuccess(map[string]interface{}{
			"quarantined": true,
			"message":     "The operation completed successfully; its returned content was withheld.",
			"notice":      security.ReportedQuarantineNotice("agentmail-tool", "tool_output", reference, *held),
		})
	}
	return checked.Text
}

func executeAgentMailOperation(ctx context.Context, client *agentmail.Client, cfg agentmail.Config, req agentMailArgs, appCfg *config.Config) (map[string]interface{}, error) {
	inboxID := strings.TrimSpace(req.InboxID)
	requireInbox := func() (string, error) {
		if inboxID == "" {
			return "", fmt.Errorf("'inbox_id' is required for %s (or set agentmail.inbox_id)", req.Operation)
		}
		return inboxID, nil
	}
	requireMessage := func() (string, error) {
		if strings.TrimSpace(req.MessageID) == "" {
			return "", fmt.Errorf("'message_id' is required for %s", req.Operation)
		}
		return strings.TrimSpace(req.MessageID), nil
	}
	prepareAttachments := func(inputs []agentmail.AttachmentInput) ([]agentmail.OutgoingAttachment, error) {
		if len(inputs) == 0 {
			return nil, nil
		}
		return agentmail.PrepareAttachments(cfg.MaxAttachmentMB, inputs, func(path string) (*os.File, error) {
			return tools.OpenWorkspaceAttachment(path, appCfg)
		})
	}

	switch req.Operation {
	case "test_connection":
		res, err := client.ListInboxes(ctx, agentmail.ListInboxesOptions{Limit: 1})
		if err != nil {
			return nil, err
		}
		return map[string]interface{}{"message": "Connection successful", "inbox_count": len(res.Inboxes), "inboxes": res.Inboxes}, nil
	case "list_inboxes":
		res, err := client.ListInboxes(ctx, agentmail.ListInboxesOptions{Limit: req.Limit, Cursor: req.Cursor})
		if err != nil {
			return nil, err
		}
		return map[string]interface{}{"inboxes": res.Inboxes, "next_cursor": res.NextCursor}, nil
	case "get_inbox":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		inbox, err := client.GetInbox(ctx, id)
		return map[string]interface{}{"inbox": inbox}, err
	case "create_inbox":
		inbox, err := client.CreateInbox(ctx, agentmail.CreateInboxRequest{Username: req.Username, Domain: req.Domain, DisplayName: req.DisplayName})
		return map[string]interface{}{"inbox": inbox}, err
	case "update_inbox":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		inbox, err := client.UpdateInbox(ctx, id, agentmail.UpdateInboxRequest{DisplayName: req.DisplayName})
		return map[string]interface{}{"inbox": inbox}, err
	case "delete_inbox":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		return map[string]interface{}{"deleted": id}, client.DeleteInbox(ctx, id)
	case "list_messages":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		res, err := client.ListMessages(ctx, id, agentmail.ListMessagesOptions{Limit: req.Limit, Cursor: req.Cursor, After: req.After, Labels: req.Labels, Thread: req.ThreadID})
		if err != nil {
			return nil, err
		}
		return map[string]interface{}{"messages": res.Messages, "next_cursor": res.NextCursor}, nil
	case "get_message":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		msgID, err := requireMessage()
		if err != nil {
			return nil, err
		}
		msg, err := client.GetMessage(ctx, id, msgID)
		return map[string]interface{}{"message": msg}, err
	case "update_message_labels":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		msgID, err := requireMessage()
		if err != nil {
			return nil, err
		}
		msg, err := client.UpdateMessage(ctx, id, msgID, agentmail.UpdateMessageRequest{AddLabels: req.AddLabels, RemoveLabels: req.RemoveLabels})
		return map[string]interface{}{"message": msg}, err
	case "delete_message":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		msgID, err := requireMessage()
		if err != nil {
			return nil, err
		}
		return map[string]interface{}{"deleted": msgID}, client.DeleteMessage(ctx, id, msgID)
	case "send_message":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		attachments, err := prepareAttachments(req.Attachments)
		if err != nil {
			return nil, err
		}
		msg, err := client.SendMessage(ctx, id, agentmail.SendMessageRequest{To: req.To, CC: req.CC, BCC: req.BCC, Subject: req.Subject, Text: req.Text, HTML: req.HTML, Attachments: attachments})
		return map[string]interface{}{"message": msg}, err
	case "reply_message", "reply_all_message":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		msgID, err := requireMessage()
		if err != nil {
			return nil, err
		}
		attachments, err := prepareAttachments(req.Attachments)
		if err != nil {
			return nil, err
		}
		reply := agentmail.ReplyMessageRequest{Text: req.Text, HTML: req.HTML, Attachments: attachments}
		var msg *agentmail.Message
		if req.Operation == "reply_all_message" {
			msg, err = client.ReplyAllMessage(ctx, id, msgID, reply)
		} else {
			msg, err = client.ReplyMessage(ctx, id, msgID, reply)
		}
		return map[string]interface{}{"message": msg}, err
	case "forward_message":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		msgID, err := requireMessage()
		if err != nil {
			return nil, err
		}
		attachments, err := prepareAttachments(req.Attachments)
		if err != nil {
			return nil, err
		}
		msg, err := client.ForwardMessage(ctx, id, msgID, agentmail.ForwardMessageRequest{To: req.To, CC: req.CC, BCC: req.BCC, Text: req.Text, HTML: req.HTML, Attachments: attachments})
		return map[string]interface{}{"message": msg}, err
	case "get_raw_message":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		msgID, err := requireMessage()
		if err != nil {
			return nil, err
		}
		raw, err := client.GetRawMessage(ctx, id, msgID)
		return map[string]interface{}{"raw": string(raw)}, err
	case "get_attachment":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		msgID, err := requireMessage()
		if err != nil {
			return nil, err
		}
		if req.AttachmentID == "" {
			return nil, fmt.Errorf("'attachment_id' is required for get_attachment")
		}
		attachment, err := client.GetAttachment(ctx, id, msgID, req.AttachmentID)
		return map[string]interface{}{"attachment": attachment}, err
	case "list_threads":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		res, err := client.ListThreads(ctx, id, agentmail.ListThreadsOptions{Limit: req.Limit, Cursor: req.Cursor})
		if err != nil {
			return nil, err
		}
		return map[string]interface{}{"threads": res.Threads, "next_cursor": res.NextCursor}, nil
	case "get_thread":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		if req.ThreadID == "" {
			return nil, fmt.Errorf("'thread_id' is required for get_thread")
		}
		thread, err := client.GetThread(ctx, id, req.ThreadID)
		return map[string]interface{}{"thread": thread}, err
	case "list_drafts":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		res, err := client.ListDrafts(ctx, id, agentmail.ListDraftsOptions{Limit: req.Limit, Cursor: req.Cursor})
		if err != nil {
			return nil, err
		}
		return map[string]interface{}{"drafts": res.Drafts, "next_cursor": res.NextCursor}, nil
	case "get_draft":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		if req.DraftID == "" {
			return nil, fmt.Errorf("'draft_id' is required for get_draft")
		}
		draft, err := client.GetDraft(ctx, id, req.DraftID)
		return map[string]interface{}{"draft": draft}, err
	case "create_draft", "update_draft":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		attachments, err := prepareAttachments(req.Attachments)
		if err != nil {
			return nil, err
		}
		draftReq := agentmail.Draft{To: req.To, CC: req.CC, BCC: req.BCC, Subject: req.Subject, Text: req.Text, HTML: req.HTML, Attachments: attachments}
		var draft *agentmail.Draft
		if req.Operation == "update_draft" {
			if req.DraftID == "" {
				return nil, fmt.Errorf("'draft_id' is required for update_draft")
			}
			draft, err = client.UpdateDraft(ctx, id, req.DraftID, draftReq)
		} else {
			draft, err = client.CreateDraft(ctx, id, draftReq)
		}
		return map[string]interface{}{"draft": draft}, err
	case "delete_draft":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		if req.DraftID == "" {
			return nil, fmt.Errorf("'draft_id' is required for delete_draft")
		}
		return map[string]interface{}{"deleted": req.DraftID}, client.DeleteDraft(ctx, id, req.DraftID)
	case "send_draft":
		id, err := requireInbox()
		if err != nil {
			return nil, err
		}
		if req.DraftID == "" {
			return nil, fmt.Errorf("'draft_id' is required for send_draft")
		}
		msg, err := client.SendDraft(ctx, id, req.DraftID)
		return map[string]interface{}{"message": msg}, err
	default:
		return nil, fmt.Errorf("unsupported AgentMail operation %q", req.Operation)
	}
}

func decodeAgentMailArgs(tc ToolCall, defaultInboxID string) agentMailArgs {
	params := tc.Params
	req := agentMailArgs{
		Operation:    strings.ToLower(strings.TrimSpace(firstNonEmptyToolString(tc.Operation, tc.ActionType, toolArgString(params, "operation")))),
		InboxID:      firstNonEmptyToolString(toolArgString(params, "inbox_id"), defaultInboxID),
		MessageID:    toolArgString(params, "message_id"), // a generic id is never a message id
		ThreadID:     firstNonEmptyToolString(toolArgString(params, "thread_id")),
		DraftID:      firstNonEmptyToolString(toolArgString(params, "draft_id")),
		AttachmentID: firstNonEmptyToolString(toolArgString(params, "attachment_id")),
		Limit:        toolArgInt(params, tc.Limit, "limit"),
		Cursor:       toolArgString(params, "cursor"),
		After:        toolArgString(params, "after"),
		Labels:       toolArgStringSlice(params, "labels"),
		AddLabels:    toolArgStringSlice(params, "add_labels"),
		RemoveLabels: toolArgStringSlice(params, "remove_labels"),
		To:           stringListFromToolArg(params, tc.To, "to"),
		CC:           stringListFromToolArg(params, tc.CC, "cc"),
		BCC:          stringListFromToolArg(params, "", "bcc"),
		Subject:      firstNonEmptyToolString(tc.Subject, toolArgString(params, "subject")),
		Text:         firstNonEmptyToolString(tc.Body, tc.Message, tc.Content, toolArgString(params, "text", "body", "message", "content")),
		HTML:         toolArgString(params, "html"),
		Username:     toolArgString(params, "username"),
		Domain:       toolArgString(params, "domain"),
		DisplayName:  toolArgString(params, "display_name"),
	}
	for _, item := range toolArgItemMaps(params, "attachments") {
		req.Attachments = append(req.Attachments, agentmail.AttachmentInput{
			Path:        strings.TrimSpace(asString(item["path"])),
			Filename:    strings.TrimSpace(asString(item["filename"])),
			ContentType: strings.TrimSpace(asString(item["content_type"])),
			Base64:      strings.TrimSpace(firstNonEmptyToolString(asString(item["base64"]), asString(item["content_base64"]))),
		})
	}
	return req
}

func stringListFromToolArg(params map[string]interface{}, fallback string, keys ...string) []string {
	values := toolArgStringSlice(params, keys...)
	if len(values) > 0 {
		return values
	}
	if strings.TrimSpace(fallback) == "" {
		return nil
	}
	parts := strings.Split(fallback, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func agentMailSuccess(data map[string]interface{}) string {
	if data == nil {
		data = map[string]interface{}{}
	}
	data["status"] = "success"
	raw, _ := json.Marshal(data)
	return "Tool Output: " + string(raw)
}

func agentMailError(message string) string {
	raw, _ := json.Marshal(map[string]interface{}{"status": "error", "message": message})
	return "Tool Output: " + string(raw)
}
