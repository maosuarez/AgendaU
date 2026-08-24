## MODIFIED Requirements

### Requirement: Only the Comment's Author May Update or Delete It
The system SHALL, for `PUT /comments/{comment_id}` and `DELETE /comments/{comment_id}`, first resolve the comment (404 if missing) and then require `comment.profile_id == current_user.id`; otherwise reject.

#### Scenario: Author updates own comment
- **WHEN** the authenticated user is the comment's author and submits new `content` (1-500 chars)
- **THEN** the content is updated and returned with `200 OK`

#### Scenario: Non-author attempts update
- **WHEN** the authenticated user is not the comment's author
- **THEN** the response is `403 Forbidden` ("You do not have permission to modify this comment")

#### Scenario: Comment does not exist
- **WHEN** `comment_id` does not match any comment
- **THEN** the response is `404 Not Found` ("Comment with id {id} not found")

#### Scenario: Author deletes own comment
- **WHEN** the authenticated user is the comment's author
- **THEN** the comment is deleted and `204 No Content` is returned
