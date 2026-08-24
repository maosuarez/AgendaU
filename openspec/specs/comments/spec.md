# Comments Specification

## Purpose
Lets authenticated users post short comments, optionally attached to a course, with author identity auto-assigned from the JWT, public/paginated listing, and author-only edit/delete.

## Requirements

### Requirement: Creating, Updating, and Deleting a Comment Requires Authentication
The system SHALL require `get_current_user` for `POST /comments`, `PUT /comments/{comment_id}`, `DELETE /comments/{comment_id}`, `DELETE /comments/me/all`, and `GET /comments/me/all`. `GET /comments` and `GET /comments/{comment_id}` are public.

#### Scenario: Unauthenticated create attempt
- **WHEN** a request to `POST /comments` lacks a valid Bearer token
- **THEN** the response is `401 Unauthorized`

### Requirement: Comment Content Is Bounded and Author Is Auto-Assigned
The system SHALL require `content` to be 1-500 characters for both create and update. `POST /comments` accepts `content` and optional `course_id`; `profile_id` is always set to the authenticated user's id and cannot be supplied by the client. Response is `201 Created` with the comment plus `author_name`/`author_email` filled from the current user.

#### Scenario: Empty content
- **WHEN** `content` is an empty string
- **THEN** the request fails validation (422)

#### Scenario: Content exceeds 500 characters
- **WHEN** `content` is longer than 500 characters
- **THEN** the request fails validation (422)

#### Scenario: Comment with no course
- **WHEN** `course_id` is omitted or null
- **THEN** the comment is created unattached to any course

### Requirement: Only the Comment's Author May Update or Delete It
The system SHALL, for `PUT /comments/{comment_id}` and `DELETE /comments/{comment_id}`, first resolve the comment (404 if missing) and then require `comment.profile_id == current_user.id`; otherwise reject.

#### Scenario: Author updates own comment
- **WHEN** the authenticated user is the comment's author and submits new `content` (1-500 chars)
- **THEN** the content is updated and returned with `200 OK`

#### Scenario: Non-author attempts update
- **WHEN** the authenticated user is not the comment's author
- **THEN** the response is `403 Forbidden` ("No tienes permiso para modificar este comentario")

#### Scenario: Comment does not exist
- **WHEN** `comment_id` does not match any comment
- **THEN** the response is `404 Not Found` ("Comentario con id {id} no encontrado")

#### Scenario: Author deletes own comment
- **WHEN** the authenticated user is the comment's author
- **THEN** the comment is deleted and `204 No Content` is returned

### Requirement: Comment Listing Is Paginated with Optional Filters
The system SHALL expose `GET /comments` accepting optional `course_id` and `profile_id` filters plus `page` (≥1, default 1) and `page_size` (1-100, default 10), returning `{total, page, page_size, comments}` ordered by `created_at` descending, with each comment enriched with `author_name`/`author_email`.

#### Scenario: Filter by course
- **WHEN** `GET /comments?course_id=5` is called
- **THEN** only comments with `course_id == 5` are counted and returned, respecting pagination

#### Scenario: Page beyond available results
- **WHEN** `page` exceeds the number of available pages
- **THEN** `comments` is an empty list but `total` reflects the true total count

### Requirement: Authenticated User Can List and Bulk-Delete Their Own Comments
The system SHALL expose `GET /comments/me/all` (paginated, same params as the general listing, filtered to the current user's own comments) and `DELETE /comments/me/all` (deletes all comments owned by the current user in a single bulk operation, returning `{message, deleted_count}` with `200 OK`).

#### Scenario: Bulk self-delete
- **WHEN** an authenticated user with 4 comments calls `DELETE /comments/me/all`
- **THEN** all 4 of their comments are deleted, other users' comments are untouched, and the response reports `deleted_count: 4`
